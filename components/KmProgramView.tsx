"use client";

import { useEffect, useRef, useState } from "react";
import { Td, Th } from "@/components/Tabel";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DanaTag } from "@/components/DanaTag";
import { Field, Input, Select } from "@/components/Field";
import { KategoriProgramModal } from "@/components/KategoriProgramModal";
import { Modal } from "@/components/Modal";
import { Toast } from "@/components/Toast";
import { fmtTanggal } from "@/lib/tanggal";
import { useAuth } from "@/lib/useAuth";
import {
  KmDonationStatus,
  KmProgram,
  KmProgramDonation,
  KmProgramFilter,
  KmProgramList,
  listKmProgramDonations,
  listKmPrograms,
  mergeKmProgram,
  renameKmProgram,
} from "@/lib/kmProgram";

const fmtRp = (n: string | number) =>
  "Rp " + Math.round(typeof n === "string" ? Number(n) : n).toLocaleString("id-ID");

const STATUS_TONE: Record<string, "warn" | "info" | "success"> = {
  paid: "warn",
  ditransfer: "info",
  settled: "success",
};

/** Kartu posisi uang, sekaligus filter (klik untuk menyaring, klik lagi untuk melepas). */
const STATUS_KARTU: { key: KmDonationStatus; label: string; tone: string }[] = [
  { key: "paid", label: "Di KalyanaMitta", tone: "text-km-amber-ink" },
  { key: "ditransfer", label: "Sudah ditransfer", tone: "text-km-blue-ink" },
  { key: "settled", label: "Sudah dicocokkan", tone: "text-km-green" },
];

const KATEGORI = [
  { key: "dana_operasional", label: "Dana Operasional" },
  { key: "dana_bhikkhu", label: "Dana Bhikkhu" },
  { key: "dana_perayaan", label: "Dana Perayaan" },
  { key: "dana_paramita", label: "Dana Paramita" },
];

const FILTER_AWAL = { cari: "", kategori: "", status: "" as KmDonationStatus | "" };

export type KmPeriode = { mode: "ytd" | "bulan"; year: number; month: number; vihara_id: number | null };

/**
 * Donasi KalyanaMitta per program (tampilan "Per program KM" di Penerimaan
 * Dana Umat). Nama program KM dikelompokkan otomatis (tanggal/sesi dibuang),
 * jadi "Puja Bakti Minggu 6" dan "Puja Bakti 13-12" tampil sebagai satu
 * program Puja Bakti. Periode & organisasi diatur oleh halaman induk.
 */
export function KmProgramView({
  periode,
  ready,
  statusAwal = "",
}: {
  periode: KmPeriode;
  ready: boolean;
  /** Kartu posisi uang yang langsung terpilih, mis. dari Dashboard (?status=). */
  statusAwal?: KmDonationStatus | "";
}) {
  const { mode, year, month, vihara_id: viharaId } = periode;
  const { can } = useAuth();
  const isOperator = can("km.map");
  const bolehKategori = can("journal.create");

  const [rows, setRows] = useState<KmProgram[]>([]);
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);
  const [byStatus, setByStatus] = useState<KmProgramList["by_status"]>();
  const [f, setF] = useState({ ...FILTER_AWAL, status: statusAwal });
  const [cari, setCari] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ kind: "rename" | "merge"; program: KmProgram } | null>(null);
  const [kategoriProgram, setKategoriProgram] = useState<KmProgram | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const kartuRef = useRef<HTMLDivElement>(null);

  /** Menyaring lalu menggeser layar, supaya terlihat bahwa tabel di bawahnya berubah. */
  function pilihStatus(key: KmDonationStatus) {
    const lepas = f.status === key;
    setF({ ...f, status: lepas ? "" : key });
    if (!lepas) kartuRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Pencarian dikirim setelah berhenti mengetik sebentar.
  useEffect(() => {
    const t = setTimeout(() => setCari(f.cari.trim()), 400);
    return () => clearTimeout(t);
  }, [f.cari]);

  const filter: KmProgramFilter = { cari, kategori: f.kategori, status: f.status };
  const adaFilter = Boolean(f.cari || f.kategori || f.status);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setOpen(null);
    listKmPrograms({ mode, year, month, vihara_id: viharaId }, { cari, kategori: f.kategori, status: f.status })
      .then((r) => {
        if (!alive) return;
        setRows(r.data);
        setTotal(r.total);
        setCount(r.donation_count);
        setByStatus(r.by_status);
        // Hasil saringan tinggal satu program → langsung buka rinciannya.
        if ((cari || f.kategori || f.status) && r.data.length === 1) setOpen(r.data[0].id);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [mode, year, month, viharaId, ready, reloadKey, cari, f.kategori, f.status]);

  return (
    <div data-testid="dana-view-km">
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
      {error && (
        <p className="mb-3 rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink">{error}</p>
      )}

      <div className="mb-3 grid grid-cols-3 gap-3">
        <Stat label="Total donasi" value={fmtRp(total)} tone="text-km-green" />
        <Stat label="Jumlah donasi" value={String(count)} />
        <Stat label="Program" value={String(rows.length)} />
      </div>

      {/* Posisi uang sekaligus filter: klik untuk menyaring, klik lagi untuk melepas. */}
      <div
        ref={kartuRef}
        className="mb-3 grid scroll-mt-4 grid-cols-1 gap-2 sm:grid-cols-3"
        role="group"
        aria-label="Filter posisi uang"
      >
        {STATUS_KARTU.map((k) => {
          const aktif = f.status === k.key;
          const s = byStatus?.[k.key];
          return (
            <button
              key={k.key}
              type="button"
              aria-pressed={aktif}
              data-testid={`sudah-bayar-status-${k.key}`}
              onClick={() => pilihStatus(k.key)}
              className={`group flex cursor-pointer flex-col justify-start rounded-xl border px-3 py-2 text-left transition ${
                aktif ? "border-km-ink bg-km-panel shadow-sm" : "border-km-border bg-km-panel hover:border-km-border-strong"
              }`}
            >
              <span className="flex items-center justify-between">
                <span className="text-[11px] text-km-ink-muted">{k.label}</span>
                <span className="text-[11px] text-km-ink-muted">{s?.count ?? 0} donasi</span>
              </span>
              <span className={`block text-[15px] font-semibold tabular-nums ${k.tone}`}>
                {fmtRp(s?.neto ?? s?.amount ?? 0)}
              </span>
              {k.key === "paid" && (
                <span className="block text-[10.5px] text-km-ink-muted">belum ditransfer KM</span>
              )}
              {/* Ketiga kartu memakai neto, supaya nilainya tidak turun saat donasi pindah kartu. */}
              {s && s.count > 0 && (
                <span className="block text-[10.5px] tabular-nums text-km-ink-muted">
                  {s.neto != null
                    ? `donasi ${fmtRp(s.amount)} − potongan ${fmtRp(s.komisi ?? 0)}`
                    : "jumlah donasi, sebelum potongan KM"}
                </span>
              )}
              {(aktif || (s?.count ?? 0) > 0) && (
                <span className="mt-auto block pt-1.5 text-[11px] font-semibold text-km-accent group-hover:underline">
                  {aktif ? "Tampilkan semua ×" : "Lihat donasinya ›"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="min-w-[220px] flex-[2]">
          <Input
            aria-label="Cari donasi"
            data-testid="sudah-bayar-cari"
            placeholder="Cari no. pesanan, nama donatur, no. telepon, program…"
            value={f.cari}
            onChange={(e) => setF({ ...f, cari: e.target.value })}
          />
        </div>
        <div className="min-w-[180px] flex-1">
          <Select
            aria-label="Kategori dana"
            data-testid="sudah-bayar-kategori"
            value={f.kategori}
            onChange={(e) => setF({ ...f, kategori: e.target.value })}
          >
            <option value="">Semua kategori dana</option>
            {KATEGORI.map((k) => (
              <option key={k.key} value={k.key}>{k.label}</option>
            ))}
          </Select>
        </div>
        {adaFilter && (
          <Button size="sm" variant="default" data-testid="sudah-bayar-reset" onClick={() => setF({ ...FILTER_AWAL })}>
            Reset filter
          </Button>
        )}
      </div>

      <Card className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
        {rows.length > 0 && (
          <p className="border-b border-km-border px-3 py-2 text-[11px] text-km-ink-muted">
            Klik nama program untuk melihat donasinya.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-km-bg">
              <tr>
                <Th>Program</Th>
                <Th>Kategori Dana</Th>
                <Th className="text-right">Donasi</Th>
                <Th className="text-right">Donasi di KalyanaMitta</Th>
                <Th className="text-right">Donasi sudah ditransfer</Th>
                <Th className="text-right">Donasi sudah dicocokkan</Th>
                <Th className="text-right">Total</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-km-ink-muted">
                    {adaFilter
                      ? "Tidak ada donasi yang cocok dengan pencarian/filter."
                      : "Belum ada donasi KalyanaMitta pada periode ini."}
                  </td>
                </tr>
              )}
              {rows.map((p) => (
                <ProgramRow
                  key={p.id}
                  p={p}
                  expanded={open === p.id}
                  onToggle={() => setOpen(open === p.id ? null : p.id)}
                  periode={periode}
                  filter={filter}
                  onKategori={bolehKategori && p.id !== 0 ? () => setKategoriProgram(p) : undefined}
                  onRename={isOperator && p.id !== 0 ? () => setEdit({ kind: "rename", program: p }) : undefined}
                  onMerge={isOperator && p.id !== 0 ? () => setEdit({ kind: "merge", program: p }) : undefined}
                />
              ))}
            </tbody>
          </table>
        </div>
        {rows.length > 0 && (
          <p className="border-t border-km-border px-3 py-2 text-[11px] text-km-ink-muted">
            Angka per program adalah donasi umat sebelum potongan KM.
          </p>
        )}
      </Card>

      {kategoriProgram && (
        <KategoriProgramModal
          program={kategoriProgram}
          viharaId={viharaId}
          onClose={() => setKategoriProgram(null)}
          onDone={(message) => {
            setKategoriProgram(null);
            setToast({ message, tone: "success" });
            setOpen(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {edit && (
        <EditModal
          kind={edit.kind}
          program={edit.program}
          others={rows.filter((r) => r.id !== 0 && r.id !== edit.program.id)}
          onClose={() => setEdit(null)}
          onDone={(message) => {
            setEdit(null);
            setToast({ message, tone: "success" });
            setOpen(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, tone = "text-km-ink" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-km-border bg-km-panel px-3 py-2.5">
      <p className="text-[11px] text-km-ink-muted">{label}</p>
      <p className={`text-[16px] font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function ProgramRow({
  p,
  expanded,
  onToggle,
  periode,
  filter,
  onKategori,
  onRename,
  onMerge,
}: {
  p: KmProgram;
  expanded: boolean;
  onToggle: () => void;
  periode: KmPeriode;
  filter: KmProgramFilter;
  onKategori?: () => void;
  onRename?: () => void;
  onMerge?: () => void;
}) {
  const [items, setItems] = useState<KmProgramDonation[] | null>(null);

  useEffect(() => {
    if (!expanded) return;
    setItems(null);
    listKmProgramDonations(p.id, periode, filter)
      .then(setItems)
      .catch(() => setItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, p.id, periode.mode, periode.year, periode.month, periode.vihara_id, filter.cari, filter.kategori, filter.status]);

  return (
    <>
      <tr className="cursor-pointer border-t border-km-border hover:bg-km-panel-soft" onClick={onToggle}>
        <Td className="font-medium">
          <button type="button" aria-expanded={expanded} className="flex items-start gap-1.5 text-left">
            <span
              aria-hidden
              className={`text-[15px] leading-[18px] text-km-ink-muted transition-transform ${expanded ? "rotate-90" : ""}`}
            >
              ›
            </span>
            <span>
              {p.name}
              {p.session_count > 1 && (
                <span className="ml-1 text-[11px] font-normal text-km-ink-muted">· {p.session_count} sesi</span>
              )}
            </span>
          </button>
        </Td>
        <Td>
          <div className="flex flex-wrap gap-1">
            {p.categories.map((c) => (
              <DanaTag key={c} category={c} />
            ))}
          </div>
        </Td>
        <Td className="text-right tabular-nums">{p.donation_count}</Td>
        <Td className="whitespace-nowrap text-right tabular-nums">{fmtRp(p.total_paid)}</Td>
        <Td className="whitespace-nowrap text-right tabular-nums">{fmtRp(p.total_ditransfer)}</Td>
        <Td className="whitespace-nowrap text-right tabular-nums">{fmtRp(p.total_settled)}</Td>
        <Td className="whitespace-nowrap text-right font-semibold tabular-nums text-km-green">{fmtRp(p.total)}</Td>
        <Td className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
          {onKategori && (
            <Button variant="default" onClick={onKategori}>Kategori dana</Button>
          )}{" "}
          {onRename && (
            <Button variant="default" onClick={onRename}>Ganti nama</Button>
          )}{" "}
          {onMerge && (
            <Button variant="default" onClick={onMerge}>Gabungkan</Button>
          )}
        </Td>
      </tr>
      {expanded && (
        <tr className="border-t border-km-border bg-km-panel-soft">
          <td colSpan={8} className="px-3 py-2">
            {items === null ? (
              <p className="py-2 text-[11px] text-km-ink-muted">Memuat…</p>
            ) : items.length === 0 ? (
              <p className="py-2 text-[11px] text-km-ink-muted">Tidak ada donasi.</p>
            ) : (
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-left text-km-ink-muted">
                    <th className="py-1 pr-2">No. donasi</th>
                    <th className="py-1 pr-2">Tanggal</th>
                    <th className="py-1 pr-2">Donatur</th>
                    <th className="py-1 pr-4 text-right">Jumlah</th>
                    <th className="py-1 pr-2">Status</th>
                    <th className="py-1 pr-2">Sesi (nama di KalyanaMitta)</th>
                    <th className="py-1 pr-2">Organisasi</th>
                    <th className="py-1">Penerimaan</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((d) => (
                    <tr key={d.id} className="border-t border-km-border">
                      <td className="kode whitespace-nowrap py-1 pr-2">{d.ref}</td>
                      <td className="py-1 pr-2 whitespace-nowrap">{fmtTanggal(d.date)}</td>
                      <td className="py-1 pr-2">
                        {d.donor_name ?? "Anonim"}
                        {d.donor_phone && (
                          <div className="whitespace-nowrap text-[10px] text-km-ink-muted">{d.donor_phone}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-1 pr-4 text-right tabular-nums">{fmtRp(d.amount)}</td>
                      <td className="py-1 pr-2">
                        <Badge tone={STATUS_TONE[d.status] ?? "neutral"}>{d.status_label}</Badge>
                      </td>
                      <td className="py-1 pr-2">{d.session ?? "—"}</td>
                      <td className="py-1 pr-2">{d.vihara_name ?? "—"}</td>
                      <td className="kode py-1">{d.penerimaan_code ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function EditModal({
  kind,
  program,
  others,
  onClose,
  onDone,
}: {
  kind: "rename" | "merge";
  program: KmProgram;
  others: KmProgram[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [name, setName] = useState(program.name);
  const [intoId, setIntoId] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (kind === "rename") {
        await renameKmProgram(program.id, name.trim());
        onDone(`Program diganti nama menjadi "${name.trim()}".`);
      } else {
        const res = await mergeKmProgram(program.id, intoId as number);
        const into = others.find((o) => o.id === intoId);
        onDone(`"${program.name}" digabung ke "${into?.name}" (${res.moved} donasi).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={kind === "rename" ? `Ganti nama "${program.name}"` : `Gabungkan "${program.name}"`}
      onClose={onClose}
      onSubmit={handleSubmit}
      width="max-w-md"
      footer={
        <>
          <Button type="button" variant="default" onClick={onClose}>Batal</Button>
          <Button
            type="submit"
            variant="primary"
            disabled={pending || (kind === "rename" ? !name.trim() : !intoId)}
          >
            {pending ? "Menyimpan…" : kind === "rename" ? "Simpan" : "Gabungkan"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {kind === "rename" ? (
          <Field label="Nama program">
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        ) : (
          <>
            <Field label="Gabungkan ke program">
              <Select required value={intoId ?? ""} onChange={(e) => setIntoId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">— pilih program —</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </Select>
            </Field>
            <p className="text-[11px] text-km-ink-muted">
              Berlaku untuk semua organisasi. Donasi berikutnya dengan penulisan yang sama otomatis masuk ke program
              tujuan.
            </p>
          </>
        )}
        {error && (
          <p className="rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink">{error}</p>
        )}
      </div>
    </Modal>
  );
}
