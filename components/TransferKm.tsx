"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Card, CardHeader } from "@/components/Card";
import { DanaTag } from "@/components/DanaTag";
import { LapRow } from "@/components/ReportRows";
import { Td, TdNominal, Th, ThNominal, TrKosong } from "@/components/Tabel";
import { num } from "@/lib/kasBank";
import type { KmProgramList } from "@/lib/kmProgram";
import { bukaRunTransfer } from "@/lib/reconciliation";
import { fmtTanggal } from "@/lib/tanggal";
import { useAuth } from "@/lib/useAuth";
import {
  barisPiutangKm,
  catatanPendapatanKm,
  getKmTransferDonasi,
  KmTransfer,
  KmTransferDonasi,
  KmTransferResponse,
  RincianPiutangKm,
} from "@/lib/transferKm";

const fmtRp = (n: string | number) => "Rp " + Math.round(num(n)).toLocaleString("id-ID");

/** Rincian isi 1160 di bawah barisnya pada laporan posisi keuangan. */
export function RincianPiutang({ r, indent = 2 }: { r?: RincianPiutangKm; indent?: number }) {
  return (
    <>
      {barisPiutangKm(r).map((b) => (
        <LapRow key={b.label} indent={indent} label={`– ${b.label}`} value={b.nilai} tone="muted" labelMuted />
      ))}
    </>
  );
}

/** Catatan selisih pendapatan vs uang masuk; hilang setelah semua transfer di-Approve. */
export function CatatanKm({ r, className = "" }: { r?: RincianPiutangKm; className?: string }) {
  const teks = catatanPendapatanKm(r);
  if (!teks) return null;
  return (
    <p
      data-testid="catatan-km"
      className={`bg-km-amber-soft px-4 py-2 text-[11px] leading-relaxed text-km-amber-ink ${className}`}
    >
      ⓘ {teks}
    </p>
  );
}

/** Isi satu transfer (satu group KM): donasi mana saja, lalu total − potongan = masuk rekening. */
function IsiTransfer({ t }: { t: KmTransfer }) {
  const [rows, setRows] = useState<KmTransferDonasi[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getKmTransferDonasi(t.id)
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat donasi"));
    return () => {
      alive = false;
    };
  }, [t.id]);

  if (error) return <p className="py-2 text-[11px] text-km-red-ink">{error}</p>;
  if (!rows) return <p className="py-2 text-[11px] text-km-ink-muted">Memuat…</p>;
  return (
    <table className="w-full text-[11px]" data-testid="isi-transfer-km">
      <thead>
        <tr className="text-left text-km-ink-muted">
          <th className="py-1 pr-2 font-medium">No. donasi</th>
          <th className="py-1 pr-2 font-medium">Tanggal</th>
          <th className="py-1 pr-2 font-medium">Donatur</th>
          <th className="py-1 pr-2 font-medium">Program</th>
          <th className="py-1 pr-2 font-medium">Kategori dana</th>
          <th className="py-1 text-right font-medium">Jumlah</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.id} className="border-t border-km-border">
            <td className="kode whitespace-nowrap py-1 pr-2">{d.ref}</td>
            <td className="whitespace-nowrap py-1 pr-2">{d.tanggal ? fmtTanggal(d.tanggal) : "—"}</td>
            <td className="py-1 pr-2">
              {d.donatur ?? "Anonim"}
              {d.telepon && <div className="whitespace-nowrap text-[10px] text-km-ink-muted">{d.telepon}</div>}
            </td>
            <td className="py-1 pr-2">{d.program ?? "—"}</td>
            <td className="py-1 pr-2">
              <DanaTag category={d.category} />
            </td>
            <td className="whitespace-nowrap py-1 text-right tabular-nums">{fmtRp(d.jumlah)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t border-km-border-strong">
        {[
          { label: "Total donasi", nilai: fmtRp(t.gross), kelas: "" },
          { label: "Potongan KM", nilai: `− ${fmtRp(t.komisi)}`, kelas: "text-km-red-ink" },
          { label: "Masuk ke rekening", nilai: fmtRp(t.neto), kelas: "font-semibold text-km-green" },
        ].map((b) => (
          <tr key={b.label}>
            <td colSpan={5} className="py-0.5 pr-2 text-right text-km-ink-muted">{b.label}</td>
            <td className={`whitespace-nowrap py-0.5 text-right tabular-nums ${b.kelas}`}>{b.nilai}</td>
          </tr>
        ))}
      </tfoot>
    </table>
  );
}

/** Daftar transfer KM: donasi umat − potongan = masuk ke rekening. */
export function DaftarTransferKm({
  data,
  loading,
  error,
}: {
  data: KmTransferResponse | null;
  loading: boolean;
  error: string | null;
}) {
  const router = useRouter();
  const { user, can } = useAuth();
  const [terbuka, setTerbuka] = useState<number | null>(null);
  const [membuka, setMembuka] = useState<number | null>(null);
  const [gagal, setGagal] = useState<string | null>(null);
  const rows = data?.data ?? [];
  // API hanya mengizinkan rekonsiliasi dari tingkat yayasan ke atas: rekening
  // korannya memuat mutasi semua organisasi pemakai rekening itu.
  const bolehRekon = can("reconcile.import") && user?.scope_type !== "vihara";

  async function cocokkan(t: KmTransfer) {
    if (t.bank_account_id == null) return;
    setMembuka(t.id);
    setGagal(null);
    try {
      router.push(`/rekonsiliasi/${await bukaRunTransfer(t.bank_account_id, t.tanggal)}`);
    } catch (e) {
      setGagal(e instanceof Error ? e.message : "Gagal membuka rekonsiliasi");
      setMembuka(null);
    }
  }

  // Nama organisasi hanya perlu bila transfernya milik lebih dari satu.
  const multi = new Set(rows.map((r) => r.vihara_name)).size > 1;
  return (
    <section id="transfer-km" data-testid="transfer-km" className="mb-4 scroll-mt-20">
      <Card className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <CardHeader
          title="Transfer dari KalyanaMitta"
          subtitle="Satu baris = satu group transfer. Klik barisnya untuk melihat donasi di dalamnya."
        />
        {gagal && <p className="px-4 py-2 text-[12px] text-km-red-ink">{gagal}</p>}
        {error ? (
          <p className="px-4 py-3 text-[12px] text-km-red-ink">{error}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="bg-km-bg">
                <tr>
                  <Th>Kode</Th>
                  <Th>Tanggal</Th>
                  <ThNominal>Donasi umat</ThNominal>
                  <ThNominal>Potongan KM</ThNominal>
                  <ThNominal>Masuk ke rekening</ThNominal>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <TrKosong colSpan={6}>
                    {data ? "Belum ada transfer dari KalyanaMitta pada periode ini." : "Memuat…"}
                  </TrKosong>
                ) : (
                  rows.map((t) => (
                    <Fragment key={t.id}>
                      <tr
                        data-testid="transfer-km-baris"
                        className="cursor-pointer border-t border-km-border hover:bg-km-panel-soft"
                        onClick={() => setTerbuka(terbuka === t.id ? null : t.id)}
                      >
                        <Td className="whitespace-nowrap">
                          <button
                            type="button"
                            aria-expanded={terbuka === t.id}
                            aria-label={`Lihat donasi ${t.ref}`}
                            className="inline-flex items-center gap-1.5"
                          >
                            <span
                              aria-hidden
                              className={`text-[15px] leading-none text-km-ink-muted transition-transform ${terbuka === t.id ? "rotate-90" : ""}`}
                            >
                              ›
                            </span>
                            <span className="kode">{t.ref}</span>
                          </button>
                          {multi && <div className="text-[10px] text-km-ink-muted">{t.vihara_name}</div>}
                        </Td>
                        <Td className="whitespace-nowrap">{fmtTanggal(t.tanggal)}</Td>
                        <TdNominal>
                          {fmtRp(t.gross)}
                          <div className="text-[10px] text-km-ink-muted">{t.jumlah_donasi} donasi</div>
                        </TdNominal>
                        <TdNominal className="text-km-red-ink">− {fmtRp(t.komisi)}</TdNominal>
                        <TdNominal>
                          <span className="font-semibold text-km-green">{fmtRp(t.neto)}</span>
                          {t.rekening && <div className="text-[10px] text-km-ink-muted">{t.rekening}</div>}
                        </TdNominal>
                        <Td className="whitespace-nowrap">
                          {t.status === "settled" ? (
                            <span className="rounded bg-km-green-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-km-green">
                              Sudah dicocokkan{t.tanggal_koran ? ` · ${fmtTanggal(t.tanggal_koran)}` : ""}
                            </span>
                          ) : (
                            <span className="rounded bg-km-purple-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-km-purple">
                              Sudah ditransfer · belum dicocokkan
                            </span>
                          )}
                          {/* Di bawah status, bukan kolom sendiri: kolom ketujuh terpotong di layar laptop. */}
                          {bolehRekon && t.status !== "settled" && (
                            <div className="mt-1.5" onClick={(e) => e.stopPropagation()}>
                              {t.bank_account_id != null ? (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  data-testid="cocokkan-transfer"
                                  disabled={membuka !== null}
                                  onClick={() => cocokkan(t)}
                                >
                                  {membuka === t.id ? "Membuka…" : "Cocokkan dengan rekening koran"}
                                </Button>
                              ) : (
                                <span className="text-[10.5px] text-km-ink-muted">Rekening tujuan belum tercatat</span>
                              )}
                            </div>
                          )}
                        </Td>
                      </tr>
                      {terbuka === t.id && (
                        <tr className="border-t border-km-border bg-km-panel-soft">
                          <td colSpan={6} className="px-4 py-2">
                            <IsiTransfer t={t} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}

/**
 * Uang yang sudah ditransfer KM untuk satu kategori dana (neto), di samping
 * Total Penerimaan yang sebelum potongan. Kosong bila belum ada transfer.
 *
 * Neto null = satu transfer berisi donasi kategori/periode lain juga; KM
 * memotong per transfer, jadi yang ditampilkan jumlah donasinya.
 */
export function KotakTransferKategori({ status }: { status?: KmProgramList["by_status"] }) {
  const menunggu = status?.ditransfer;
  const cocok = status?.settled;
  const ada = [menunggu, cocok].filter((s) => s !== undefined && s.count > 0) as NonNullable<typeof menunggu>[];
  if (ada.length === 0) return null;
  const pasti = ada.every((s) => s.neto != null);
  const nilai = (s: (typeof ada)[number]) => (pasti ? num(s.neto ?? 0) : s.amount);
  const jumlah = (f: (s: (typeof ada)[number]) => number) => ada.reduce((a, s) => a + f(s), 0);
  const posisi =
    ada.length === 2
      ? `${fmtRp(nilai(ada[0]))} belum dicocokkan, ${fmtRp(nilai(ada[1]))} sudah`
      : ada[0] === menunggu
        ? "belum dicocokkan"
        : "sudah dicocokkan";
  return (
    <div className="min-w-[200px] flex-1" data-testid="kotak-transfer-kategori">
      <div className="text-[11px] text-km-ink-muted">
        {pasti ? "Ditransfer KalyanaMitta (neto)" : "Donasi yang sudah ditransfer KalyanaMitta"}
      </div>
      <div className={`text-[18px] font-medium tabular-nums ${ada[0] === menunggu ? "text-km-purple" : "text-km-green"}`}>
        {fmtRp(jumlah(nilai))}
      </div>
      <div className="text-[10.5px] tabular-nums text-km-ink-muted">
        {pasti
          ? `donasi ${fmtRp(jumlah((s) => s.amount))} − potongan ${fmtRp(jumlah((s) => num(s.komisi ?? 0)))}`
          : "sebelum potongan KM"}
        <div>{posisi}</div>
      </div>
    </div>
  );
}

/** Satu baris di tab "Semua donasi per kategori": neto transfer yang belum dicocokkan. */
export function InfoTransferKm({ data, onBuka }: { data: KmTransferResponse | null; onBuka: () => void }) {
  const menunggu = (data?.data ?? []).filter((t) => t.status !== "settled");
  if (menunggu.length === 0) return null;
  const jumlah = (k: "gross" | "komisi" | "neto") => menunggu.reduce((a, t) => a + num(t[k]), 0);
  return (
    <button
      type="button"
      onClick={onBuka}
      data-testid="info-transfer-km"
      className="mb-3 block w-full rounded-lg border border-km-border bg-km-purple-soft px-3 py-2 text-left text-[12px] text-km-purple hover:border-km-border-strong"
    >
      KalyanaMitta <strong>sudah mentransfer</strong>{" "}
      <strong className="tabular-nums">{fmtRp(jumlah("neto"))}</strong> (donasi {fmtRp(jumlah("gross"))} − potongan{" "}
      {fmtRp(jumlah("komisi"))}). Belum dicocokkan dengan rekening koran.{" "}
      <span className="underline">Lihat rincian</span>
    </button>
  );
}
