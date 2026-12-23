"use client";

import { Card, CardHeader } from "@/components/Card";
import { LapRow } from "@/components/ReportRows";
import { Td, TdNominal, Th, ThNominal, TrKosong } from "@/components/Tabel";
import { num } from "@/lib/kasBank";
import type { KmProgramList } from "@/lib/kmProgram";
import { fmtTanggal } from "@/lib/tanggal";
import {
  barisPiutangKm,
  catatanPendapatanKm,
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
  const rows = data?.data ?? [];
  // Nama organisasi hanya perlu bila transfernya milik lebih dari satu.
  const multi = new Set(rows.map((r) => r.vihara_name)).size > 1;
  return (
    <section id="transfer-km" data-testid="transfer-km" className="mb-4 scroll-mt-20">
      <Card className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <CardHeader
          title="Transfer dari KalyanaMitta"
          subtitle="Donasi umat dikurangi potongan KM = uang yang masuk ke rekening"
        />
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
                    <tr key={t.id} data-testid="transfer-km-baris" className="border-t border-km-border">
                      <Td className="whitespace-nowrap">
                        <span className="kode">{t.ref}</span>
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
                          <span className="rounded bg-km-blue-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-km-blue-ink">
                            Sudah ditransfer · belum dicocokkan
                          </span>
                        )}
                      </Td>
                    </tr>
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
      <div className="text-[18px] font-medium tabular-nums text-km-blue-ink">{fmtRp(jumlah(nilai))}</div>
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
      className="mb-3 block w-full rounded-lg border border-km-border bg-km-blue-soft px-3 py-2 text-left text-[12px] text-km-blue-ink hover:border-km-border-strong"
    >
      KalyanaMitta <strong>sudah mentransfer</strong>{" "}
      <strong className="tabular-nums">{fmtRp(jumlah("neto"))}</strong> (donasi {fmtRp(jumlah("gross"))} − potongan{" "}
      {fmtRp(jumlah("komisi"))}). Belum dicocokkan dengan rekening koran.{" "}
      <span className="underline">Lihat rincian</span>
    </button>
  );
}
