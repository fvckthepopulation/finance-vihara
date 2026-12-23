"use client";

import { fmtTanggal } from "@/lib/tanggal";
import Link from "next/link";
import { ChangeEvent, DragEvent, FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, Select, Textarea } from "@/components/Field";
import { Modal } from "@/components/Modal";
import { Toast } from "@/components/Toast";
import { num } from "@/lib/kasBank";
import { MONTHS_ID } from "@/lib/laporanKeuangan";
import {
  AkunLawan,
  ApprovePair,
  JenisContohKoran,
  MatchedPair,
  OrganisasiOption,
  PosisiSaldo,
  RunDetail,
  StatementLine,
  SuggestionCandidate,
  SystemRow,
  TANDA_SETORAN_TUNAI,
  approvePairs,
  batalApprove,
  batalkanPenyesuaian,
  batalkanSetoranTunai,
  completeRun,
  deleteStatementLine,
  getRun,
  getSuggestions,
  importStatementFile,
  isTanda,
  matchLine,
  tandaiPenyesuaian,
  tandaiSetoranTunai,
  tolakSaran,
  unduhContohKoran,
  unmatchLine,
} from "@/lib/reconciliation";
import { useAuth } from "@/lib/useAuth";
import { dialog } from "@/components/Dialog";

const fmtRp = (n: string | number | null | undefined) =>
  "Rp " + Math.round(num(n)).toLocaleString("id-ID");
const fmtTgl = (iso: string) => fmtTanggal(iso);

type Arah = "masuk" | "keluar";

/** Arah mutasi baris koran — konvensi penyimpanan: debit = masuk, kredit = keluar. */
const lineDirection = (l: StatementLine): Arah => (num(l.debit) > 0 ? "masuk" : "keluar");
const lineAmount = (l: StatementLine): number => num(l.debit) || num(l.credit);

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Chip keyakinan saran match — API kirim "high"/"medium"/"low" (atau skor angka). */
function confidenceLabel(c: string | number): string {
  const asNum = typeof c === "number" ? c : /^[\d.]+$/.test(c) ? parseFloat(c) : null;
  if (asNum != null) return `${Math.round(asNum <= 1 ? asNum * 100 : asNum)}%`;
  const map: Record<string, string> = { high: "Tinggi", medium: "Sedang", low: "Rendah" };
  return map[String(c).toLowerCase()] ?? String(c);
}

const TIPE_AKUN: Record<string, string> = {
  asset: "Aset",
  liability: "Kewajiban",
  equity: "Aset neto",
  revenue: "Pendapatan",
  expense: "Beban",
};

function AmountText({ direction, amount }: { direction: Arah; amount: string | number }) {
  return (
    <span
      className={`flex-shrink-0 text-[12px] font-semibold tabular-nums ${direction === "masuk" ? "text-km-green" : "text-km-red"}`}
    >
      {fmtRp(amount)}
    </span>
  );
}

/** Konteks bersama untuk baris-baris di dalam tab. */
type Ctx = {
  runId: number;
  detail: RunDetail;
  canImport: boolean;
  canMatch: boolean;
  /** Server latihan: baris dari file contoh boleh dihapus supaya bisa diulang. */
  modeLatihan: boolean;
  /** Approve / batalkan approve (memposting jurnal). */
  canApprove: boolean;
  reload: () => void;
  toast: (msg: string) => void;
  error: (msg: string | null) => void;
};

export default function RekonsiliasiRunPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { can, user } = useAuth();
  // Permission granular RBAC: import (unggah koran), match, finalize.
  const canImport = can("reconcile.import");
  const canMatch = can("reconcile.match");
  const canFinalize = can("reconcile.finalize");

  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<Arah>("masuk");

  const reload = useCallback(() => {
    getRun(id)
      .then((d) => {
        setDetail(d);
        setError(null);
      })
      .catch((e) => setError(errMsg(e, "Gagal memuat run")))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  if (loading && !detail) {
    return (
      <AppShell title="Rekonsiliasi" subtitle="Memuat…">
        <Card><p className="px-6 py-10 text-center text-[12px] text-km-ink-muted">Memuat…</p></Card>
      </AppShell>
    );
  }
  if (!detail) {
    return (
      <AppShell title="Rekonsiliasi" subtitle="Tidak ditemukan">
        <Card><p className="px-6 py-10 text-center text-[12px] text-km-red-ink">{error ?? "Run tidak ditemukan"}</p></Card>
      </AppShell>
    );
  }

  const { run, preview } = detail;
  const completed = run.status === "completed";
  const ctx: Ctx = {
    runId: id,
    detail,
    canImport: canImport && !completed,
    modeLatihan: user?.app?.mode_latihan ?? false,
    canMatch: canMatch && !completed,
    canApprove: canFinalize && !completed,
    reload,
    toast: setToast,
    error: setError,
  };

  // Jumlah yang masih perlu diurus per arah, untuk lencana di tab: yang
  // belum cocok + pasangan yang belum di-approve.
  const belumCocok = (arah: Arah) =>
    preview.only_system.filter((s) => s.direction === arah).length +
    preview.only_koran.filter((l) => lineDirection(l) === arah).length;
  const belumApprove = (arah: Arah) =>
    completed
      ? 0
      : preview.matched.filter((m) => lineDirection(m.line) === arah).length +
        detail.statement_lines.filter(
          (l) => l.matched_type != null && !l.approved_at && lineDirection(l) === arah,
        ).length;

  return (
    <AppShell
      title={`Rekonsiliasi ${run.bank_label}`}
      subtitle={`${run.period_month} · ${completed ? "Selesai" : "Sedang berjalan"}`}
      actions={
        <Link
          href="/rekonsiliasi"
          className="rounded-lg border border-km-border-strong bg-km-panel px-3 py-1.5 text-[12px] font-medium text-km-ink hover:bg-km-panel-soft"
        >
          ← Rekonsiliasi
        </Link>
      }
    >
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
      {error && (
        <p className="mb-3 rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink whitespace-pre-line">{error}</p>
      )}

      <div className="space-y-3.5">
        {ctx.canImport && (
          <UploadBox
            runId={id}
            jumlahBaris={detail.statement_lines.length}
            onImported={(msg, peringatan) => { reload(); setToast(msg); setError(peringatan ?? null); }}
            onError={setError}
          />
        )}
        {ctx.canImport && ctx.modeLatihan && <ContohKoranBox runId={id} onError={setError} />}

        <Card>
          <div role="tablist" className="flex gap-1 border-b border-km-border px-2">
            {(["masuk", "keluar"] as const).map((arah) => {
              const nCocok = belumCocok(arah);
              const nApprove = belumApprove(arah);
              const n = nCocok + nApprove;
              const judul = [
                nCocok > 0 ? `${nCocok} item belum cocok` : null,
                nApprove > 0 ? `${nApprove} pasangan belum di-approve` : null,
              ].filter(Boolean).join(" · ");
              return (
                <button
                  key={arah}
                  type="button"
                  role="tab"
                  aria-selected={tab === arah}
                  onClick={() => setTab(arah)}
                  className={`-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-[12.5px] transition ${
                    tab === arah
                      ? "border-km-accent font-semibold text-km-accent"
                      : "border-transparent text-km-ink-muted hover:text-km-ink"
                  }`}
                >
                  {arah === "masuk" ? "Uang Masuk" : "Uang Keluar"}
                  <span
                    className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${
                      n > 0 ? "bg-km-amber-soft text-km-amber-ink" : "bg-km-green-soft text-km-green"
                    }`}
                    title={n > 0 ? judul : "Semua sudah cocok dan di-approve"}
                  >
                    {n > 0 ? n : "✓"}
                  </span>
                </button>
              );
            })}
          </div>
          <TabArah key={tab} arah={tab} ctx={ctx} />
        </Card>

        <CompleteBar
          run={run}
          posisi={detail.posisi_saldo ?? null}
          editable={canFinalize && !completed}
          onCompleted={() => { reload(); setToast("Rekonsiliasi diselesaikan"); }}
          onError={setError}
        />
      </div>
    </AppShell>
  );
}

// ============================================================================
// Unggah file rekening koran
// ============================================================================

function UploadBox({
  runId,
  jumlahBaris,
  onImported,
  onError,
}: {
  runId: number;
  jumlahBaris: number;
  onImported: (msg: string, peringatan?: string | null) => void;
  onError: (msg: string | null) => void;
}) {
  const [drag, setDrag] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function upload(file: File) {
    setImporting(true);
    onError(null);
    try {
      const r = await importStatementFile(runId, file);
      const bagian = [`${r.imported} baris baru masuk`];
      if (r.skipped_duplicates) bagian.push(`${r.skipped_duplicates} sudah ada (dilewati)`);
      if (r.skipped_out_of_period) bagian.push(`${r.skipped_out_of_period} di luar periode`);
      if (r.saldo_koran?.saldo_akhir != null) bagian.push(`saldo akhir ${fmtRp(r.saldo_koran.saldo_akhir)}`);
      onImported(bagian.join(" · "), r.peringatan);
    } catch (err) {
      onError(errMsg(err, "Gagal mengunggah file rekening koran"));
    } finally {
      setImporting(false);
    }
  }

  function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void upload(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDrag(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !importing) void upload(file);
  }

  const pilih = () => {
    if (!importing) fileRef.current?.click();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="upload-koran"
      aria-label="Unggah file rekening koran"
      onClick={pilih}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pilih();
        }
      }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={handleDrop}
      className={`cursor-pointer rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
        drag ? "border-km-accent bg-km-blue-soft" : "border-km-border-strong bg-km-panel hover:border-km-accent hover:bg-km-panel-soft"
      } ${importing ? "cursor-wait opacity-70" : ""}`}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={handleFile}
        aria-label="File rekening koran"
      />
      <p className="text-[22px] leading-none">📄</p>
      <p className="mt-1.5 text-[13px] font-semibold text-km-ink">
        {importing ? "Mengunggah…" : jumlahBaris > 0 ? "Unggah lagi file rekening koran" : "Unggah file rekening koran"}
      </p>
      <p className="mt-0.5 text-[11px] text-km-ink-muted">
        Tarik file ke sini atau klik untuk memilih · CSV atau Excel (.xlsx) dari BCA, Mandiri, atau format umum · format dikenali otomatis ·
        sertakan kolom <strong>Saldo</strong> (atau baris Saldo Akhir) — saldo akhir rekonsiliasi diambil dari file
      </p>
      {jumlahBaris > 0 && (
        <p className="mt-1.5 text-[11px] text-km-ink-soft">
          {jumlahBaris} baris koran sudah masuk. Ada mutasi yang ketinggalan? Unggah ulang file yang lebih lengkap — baris yang sudah ada otomatis dilewati.
        </p>
      )}
    </div>
  );
}

// ============================================================================
// Mode latihan: contoh rekening koran
// ============================================================================

const PILIHAN_CONTOH: { jenis: JenisContohKoran; judul: string; isi: string }[] = [
  {
    jenis: "cocok",
    judul: "Semua transfer cocok",
    isi: "Semua transfer KalyanaMitta ada dan nominalnya sama, ditambah biaya admin dan bunga.",
  },
  {
    jenis: "tidak_cocok",
    judul: "Ada yang tidak cocok",
    isi: "Ada transfer yang beda nominal, tanpa kode group, atau belum masuk, dan uang masuk yang tidak dikenal.",
  },
];

function ContohKoranBox({ runId, onError }: { runId: number; onError: (msg: string | null) => void }) {
  const [sibuk, setSibuk] = useState<JenisContohKoran | null>(null);

  async function unduh(jenis: JenisContohKoran) {
    setSibuk(jenis);
    onError(null);
    try {
      const { blob, nama } = await unduhContohKoran(runId, jenis);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nama;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      onError(errMsg(e, "Gagal membuat contoh rekening koran"));
    } finally {
      setSibuk(null);
    }
  }

  return (
    <section data-testid="contoh-koran" className="rounded-xl border border-km-amber bg-km-amber-soft px-4 py-3">
      <p className="text-[12.5px] font-semibold text-km-amber-ink">Mode latihan: buat contoh rekening koran</p>
      <p className="mt-0.5 text-[11px] text-km-ink-soft">
        Pilih isi filenya, lalu unggah file yang terunduh ke kotak di atas. Membuat file tidak mengubah data; setelah diunggah dan
        di-approve, jurnalnya benar-benar tercatat di server latihan ini.
      </p>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {PILIHAN_CONTOH.map((p) => (
          <button
            key={p.jenis}
            type="button"
            disabled={sibuk != null}
            onClick={() => void unduh(p.jenis)}
            className="rounded-lg border border-km-border-strong bg-km-panel px-3 py-2 text-left transition hover:border-km-accent disabled:cursor-wait disabled:opacity-60"
          >
            <span className="block text-[12px] font-semibold text-km-ink">{sibuk === p.jenis ? "Membuat file…" : `⬇ ${p.judul}`}</span>
            <span className="mt-0.5 block text-[11px] text-km-ink-muted">{p.isi}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ============================================================================
// Isi satu tab (uang masuk / uang keluar)
// ============================================================================

function TabArah({ arah, ctx }: { arah: Arah; ctx: Ctx }) {
  const { detail } = ctx;
  const { preview, totals } = detail;

  // Pasangan TERSIMPAN tidak lagi muncul di preview.matched — susun dari
  // statement_lines + system_rows. Baris yang dokumennya sudah tidak ada
  // (mis. dibatalkan setelah dicocokkan) tetap ditampilkan supaya bisa dilepas.
  const previewLineIds = new Set(preview.matched.map((m) => m.line.id));
  const persisted: MatchedPair[] = [];
  const yatim: StatementLine[] = [];
  for (const l of detail.statement_lines) {
    if (l.matched_type == null || isTanda(l) || previewLineIds.has(l.id) || lineDirection(l) !== arah) continue;
    const sys = detail.system_rows.find(
      (s) => s.matched_line_id === l.id || (s.type === l.matched_type && s.id === l.matched_id),
    );
    if (!sys) {
      yatim.push(l);
      continue;
    }
    const diff = Math.abs(num(sys.amount) - lineAmount(l));
    persisted.push({ system: sys, line: l, diff, status: diff < 1 ? "cocok" : "selisih" });
  }
  const saran = preview.matched.filter((m) => lineDirection(m.line) === arah);
  const cocok = [...persisted, ...saran];
  const ditandai = detail.statement_lines.filter((l) => isTanda(l) && lineDirection(l) === arah);
  const hanyaSistem = preview.only_system.filter((s) => s.direction === arah);
  const hanyaKoran = preview.only_koran.filter((l) => lineDirection(l) === arah);

  const nCocok = cocok.filter((m) => m.status === "cocok").length;
  const nSelisih = cocok.filter((m) => m.status === "selisih").length;
  const nApproved =
    cocok.filter((m) => m.line.approved_at).length + ditandai.filter((l) => l.approved_at).length;
  const sistem = arah === "masuk" ? totals.sistem_masuk : totals.sistem_keluar;
  const koran = arah === "masuk" ? totals.koran_masuk : totals.koran_keluar;
  const belum = hanyaSistem.length + hanyaKoran.length;
  // Dokumen bulan lalu yang terbawa: tampil di daftar tapi bukan mutasi
  // periode ini, jadi tidak ikut angka "Tercatat di aplikasi".
  const terbawa = hanyaSistem.filter((s) => s.carried);
  const totalTerbawa = terbawa.reduce((t, s) => t + num(s.amount), 0);

  // Pasangan yang bisa di-approve: saran (dikirim lengkap dengan dokumennya),
  // pasangan tersimpan, dan penandaan — yang belum di-approve.
  const calon = new Map<number, ApprovePair>();
  for (const m of cocok) {
    if (m.line.approved_at) continue;
    calon.set(
      m.line.id,
      m.line.matched_type != null
        ? { line_id: m.line.id, matched_type: m.line.matched_type, matched_id: m.line.matched_id ?? undefined }
        : { line_id: m.line.id, matched_type: m.system.type, matched_id: m.system.id },
    );
  }
  for (const l of ditandai) if (!l.approved_at) calon.set(l.id, { line_id: l.id });

  const [pilih, setPilih] = useState<Set<number>>(() => new Set());
  const [approving, setApproving] = useState(false);
  const dipilih = [...calon.keys()].filter((id) => pilih.has(id));
  const semua = calon.size > 0 && dipilih.length === calon.size;
  const sel: Pilihan = {
    aktif: ctx.canApprove,
    has: (id) => pilih.has(id),
    toggle: (id) =>
      setPilih((p) => {
        const n = new Set(p);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
  };

  async function approve() {
    const pairs = dipilih.map((id) => calon.get(id)!).filter(Boolean);
    if (pairs.length === 0) return;
    setApproving(true);
    ctx.error(null);
    try {
      const ok = await dialog.confirm({
        title: `Approve ${pairs.length} pasangan`,
        message:
          "Pasangan yang di-approve dianggap sudah direkonsiliasi. Jurnal yang lahir dari rekonsiliasi langsung diposting " +
          "(komisi & uang masuk settlement KalyanaMitta, setoran tunai, penyesuaian), donasi KalyanaMitta menjadi " +
          "settled, dan KalyanaMitta dikabari.\nBisa dibatalkan nanti lewat tombol Batalkan (jurnalnya dibalik).",
        confirmLabel: "Approve",
        tone: "success",
        action: () => approvePairs(ctx.runId, pairs),
      });
      if (!ok) return;
      setPilih(new Set());
      ctx.toast(`${pairs.length} pasangan di-approve`);
      ctx.reload();
    } catch (err) {
      ctx.error(errMsg(err, "Gagal meng-approve pasangan"));
    } finally {
      setApproving(false);
    }
  }

  return (
    <div className="space-y-3.5 p-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Metric
          label={`Tercatat di aplikasi (${bulanSingkat(detail.run.period_month)})`}
          value={fmtRp(sistem)}
          tone={arah === "masuk" ? "green" : "red"}
          note={
            terbawa.length > 0
              ? `+ ${terbawa.length} item bulan lalu ${fmtRp(totalTerbawa)} belum cocok`
              : undefined
          }
        />
        <Metric label="Di rekening koran" value={fmtRp(koran)} tone={arah === "masuk" ? "green" : "red"} />
        <Metric
          label="Belum cocok"
          value={belum === 0 ? "Semua cocok ✓" : `${belum} item`}
          tone={belum === 0 ? "green" : "amber"}
        />
      </div>

      {ctx.canApprove && calon.size > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-km-blue-soft bg-km-blue-soft px-3 py-2"
          data-testid="approve-bar"
        >
          <label className="flex items-center gap-2 text-[12px] font-medium text-km-blue-ink">
            <input
              type="checkbox"
              checked={semua}
              ref={(el) => {
                if (el) el.indeterminate = dipilih.length > 0 && !semua;
              }}
              onChange={() => setPilih(semua ? new Set() : new Set(calon.keys()))}
              aria-label="Pilih semua pasangan yang belum di-approve"
            />
            Pilih semua ({calon.size} belum di-approve)
          </label>
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-km-blue-ink sm:inline">
              Centang pasangan yang benar, lalu Approve — jurnalnya langsung diposting.
            </span>
            <Button size="sm" variant="success" disabled={dipilih.length === 0 || approving} onClick={approve}>
              {approving ? "Memproses…" : `Approve (${dipilih.length})`}
            </Button>
          </div>
        </div>
      )}

      {/* ── Sudah cocok ── */}
      <div className="overflow-hidden rounded-lg border border-km-border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-km-border bg-km-panel-soft px-3 py-2">
          <p className="text-[12px] font-medium text-km-ink-soft">Sudah cocok</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <SummaryTag bg="var(--km-green-soft)" color="var(--km-green)">{nCocok} Cocok</SummaryTag>
            {nSelisih > 0 && (
              <SummaryTag bg="var(--km-amber-soft)" color="var(--km-amber-ink)">{nSelisih} Selisih</SummaryTag>
            )}
            {nApproved > 0 && (
              <SummaryTag bg="var(--km-blue-soft)" color="var(--km-blue)">{nApproved} Di-approve</SummaryTag>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2">
          <div className="border-r border-km-border bg-km-blue-soft px-3 py-1.5 text-[11px] font-semibold text-km-blue">
            📱 Data di Aplikasi
          </div>
          <div className="bg-km-green-soft px-3 py-1.5 text-[11px] font-semibold text-km-green">
            🏦 Data Rekening Koran
          </div>
        </div>
        <div data-testid="matched-body" className="max-h-[320px] overflow-y-auto">
          {cocok.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12px] text-km-ink-muted">Belum ada item yang cocok</p>
          ) : (
            cocok.map((m, i) => <MatchedRow key={`${m.line.id}-${i}`} pair={m} ctx={ctx} sel={sel} />)
          )}
        </div>
      </div>

      {/* ── Ditandai tanpa dokumen ── */}
      {(ditandai.length > 0 || yatim.length > 0) && (
        <div className="overflow-hidden rounded-lg border border-km-border">
          <div className="border-b border-km-border bg-km-panel-soft px-3 py-2">
            <p className="text-[12px] font-medium text-km-ink-soft">Ditandai tanpa dokumen di aplikasi</p>
            <p className="text-[10.5px] text-km-ink-muted">
              Jurnalnya diposting saat di-approve. Sebelum itu penandaan masih bisa dibatalkan.
            </p>
          </div>
          <div data-testid="ditandai-body">
            {ditandai.map((l) => <TandaRow key={l.id} line={l} ctx={ctx} sel={sel} />)}
            {yatim.map((l) => <YatimRow key={l.id} line={l} ctx={ctx} />)}
          </div>
        </div>
      )}

      {/* ── Belum cocok ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-[#F4A9A8]">
          <div className="px-3 py-2 text-[11px] font-semibold text-km-red" style={{ background: "#FCEBEB" }}>
            ⚠ Ada di aplikasi, belum ada di rekening koran
          </div>
          <div className="max-h-[300px] overflow-y-auto">
            {hanyaSistem.length === 0 ? (
              <p className="px-4 py-5 text-center text-[11px] text-km-ink-muted">Tidak ada — semua transaksi aplikasi sudah cocok ✓</p>
            ) : (
              hanyaSistem.map((s) => (
                <div key={`${s.type}-${s.id}`} className="flex items-center justify-between gap-2 border-b border-km-border px-3 py-2 last:border-b-0">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] text-km-ink-soft">{s.name}</p>
                    <p className="text-[10px] text-km-ink-muted">{fmtTgl(s.date)}<Terbawa row={s} /></p>
                  </div>
                  <AmountText direction={s.direction} amount={s.amount} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#F4A9A8]">
          <div className="px-3 py-2 text-[11px] font-semibold text-km-red" style={{ background: "#FCEBEB" }}>
            ⚠ Ada di rekening koran, belum ada di aplikasi
          </div>
          <div data-testid="only-koran" className="max-h-[300px] overflow-y-auto">
            {hanyaKoran.length === 0 ? (
              <p className="px-4 py-5 text-center text-[11px] text-km-ink-muted">Tidak ada — semua item koran sudah cocok ✓</p>
            ) : (
              hanyaKoran.map((l) => <UnmatchedKoranRow key={l.id} line={l} ctx={ctx} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: string;
  tone: "green" | "red" | "amber";
  note?: string;
}) {
  const warna = tone === "green" ? "text-km-green" : tone === "red" ? "text-km-red" : "text-km-amber-ink";
  return (
    <div className="rounded-lg border border-km-border px-3.5 py-2.5">
      <p className="text-[10px] uppercase tracking-wider text-km-ink-muted">{label}</p>
      <p className={`mt-0.5 text-[16px] font-semibold tabular-nums ${warna}`}>{value}</p>
      {note && (
        <p className="mt-0.5 text-[11px] text-km-amber-ink" data-testid="metric-note">
          {note}
        </p>
      )}
    </div>
  );
}

/** "2026-12" → "Des 2026". */
function bulanSingkat(periodMonth: string): string {
  const [y, m] = periodMonth.split("-").map(Number);
  const nama = MONTHS_ID[m - 1];
  return nama ? `${nama.slice(0, 3)} ${y}` : periodMonth;
}

function SummaryTag({ bg, color, children }: { bg: string; color: string; children: React.ReactNode }) {
  return (
    <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: bg, color }}>
      {children}
    </span>
  );
}

/** Penanda dokumen bulan lalu yang belum tercocokkan, terbawa ke run ini. */
function Terbawa({ row }: { row: SystemRow }) {
  if (!row.carried) return null;
  return (
    <span
      className="ml-1.5 rounded bg-km-amber-soft px-1 py-px text-[9px] font-semibold text-km-amber-ink"
      title="Transaksi periode sebelumnya yang belum ditemukan di rekening koran"
    >
      bulan lalu
    </span>
  );
}

/** Pilihan pasangan untuk di-approve (state di TabArah). */
type Pilihan = { aktif: boolean; has: (lineId: number) => boolean; toggle: (lineId: number) => void };

/** Kotak centang di depan pasangan yang belum di-approve. */
function Centang({ line, sel }: { line: StatementLine; sel: Pilihan }) {
  if (!sel.aktif || line.approved_at) return <span className="w-[13px] shrink-0" aria-hidden />;
  return (
    <input
      type="checkbox"
      className="shrink-0"
      checked={sel.has(line.id)}
      onChange={() => sel.toggle(line.id)}
      aria-label={`Pilih pasangan ${line.description}`}
    />
  );
}

/** Batalkan approve: minta alasan, jurnal rekonsiliasinya dibalik. */
async function batalkanApprove(ctx: Ctx, line: StatementLine) {
  ctx.error(null);
  const alasan = await dialog.prompt({
    title: "Batalkan approve",
    message:
      "Jurnal yang diposting saat approve dibalik dengan jurnal pembalik bertanggal sama (jurnal aslinya tetap tercatat). " +
      "Untuk transfer KalyanaMitta: pembayaran komisi dibatalkan, donasinya kembali \"ditransfer\", dan KalyanaMitta dikabari." +
      "\nPasangannya tetap tersimpan — setelah ini bisa dilepas atau di-approve lagi.",
    label: "Alasan pembatalan",
    placeholder: "Mis. salah pasangan transfer",
    confirmLabel: "Batalkan approve",
    tone: "danger",
    action: (a) => batalApprove(ctx.runId, line.id, a),
  });
  if (alasan == null) return;
  ctx.toast("Approve dibatalkan, jurnalnya sudah dibalik");
  ctx.reload();
}

/** Tombol kecil untuk melepas pasangan / membatalkan penanda. */
function LepasButton({ label, title, onClick, busy }: { label: string; title: string; onClick: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      title={title}
      className="rounded px-1.5 py-0.5 text-[10px] font-medium text-km-ink-muted hover:bg-km-panel-soft hover:text-km-red disabled:opacity-60"
    >
      {busy ? "…" : label}
    </button>
  );
}

// ============================================================================
// Pasangan cocok (2 kolom sejajar)
// ============================================================================

function MatchedRow({ pair, ctx, sel }: { pair: MatchedPair; ctx: Ctx; sel: Pilihan }) {
  const { system, line, diff, status } = pair;
  const persisted = line.matched_type != null;
  const approved = !!line.approved_at;
  const [busy, setBusy] = useState(false);

  /** Lepas: pasangan tersimpan dibuka, saran ditolak — keduanya tidak disarankan lagi. */
  async function lepas() {
    setBusy(true);
    ctx.error(null);
    try {
      if (persisted) await unmatchLine(ctx.runId, line.id);
      else await tolakSaran(ctx.runId, { line_id: line.id, matched_type: system.type, matched_id: system.id });
      ctx.toast("Pasangan dilepas");
      ctx.reload();
    } catch (err) {
      ctx.error(errMsg(err, "Gagal melepas pasangan"));
    } finally {
      setBusy(false);
    }
  }

  async function batal() {
    setBusy(true);
    try {
      await batalkanApprove(ctx, line);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`grid grid-cols-2 border-b border-km-border last:border-b-0 ${sel.has(line.id) ? "bg-km-blue-soft/40" : ""}`}>
      <div className="flex items-center justify-between gap-2 border-r border-km-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Centang line={line} sel={sel} />
          <div className="min-w-0">
            <p className="truncate text-[11px] text-km-ink-soft">{system.name}</p>
            <p className="text-[10px] text-km-ink-muted">{fmtTgl(system.date)}<Terbawa row={system} /></p>
          </div>
        </div>
        <AmountText direction={system.direction} amount={system.amount} />
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-[11px] text-km-ink-soft">{line.description}</p>
          <p className="text-[10px] text-km-ink-muted">{fmtTgl(line.date)}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          {status === "selisih" && (
            <span className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: "var(--km-amber-soft)", color: "var(--km-amber-ink)" }}>
              Δ {fmtRp(diff)}
            </span>
          )}
          <StatusPasangan line={line} persisted={persisted} />
          <AmountText direction={lineDirection(line)} amount={lineAmount(line)} />
          {approved
            ? ctx.canApprove && (
                <LepasButton label="Batalkan" title="Batalkan approve — jurnalnya dibalik" busy={busy} onClick={batal} />
              )
            : ctx.canMatch && <LepasButton label="Lepas" title="Bukan pasangannya — lepas" busy={busy} onClick={lepas} />}
        </div>
      </div>
    </div>
  );
}

/** Label status pasangan: saran → tersimpan → di-approve. */
function StatusPasangan({ line, persisted }: { line: StatementLine; persisted: boolean }) {
  if (line.approved_at) {
    return (
      <span className="text-[10px] font-semibold text-km-green" title={`Di-approve ${fmtTgl(line.approved_at)} — jurnalnya sudah diposting`}>
        ✓ di-approve
      </span>
    );
  }
  if (persisted) {
    return (
      <span className="text-[10px] font-medium text-km-ink-muted" title="Pasangan tersimpan, belum di-approve">
        belum di-approve
      </span>
    );
  }
  return (
    <span className="text-[10px] font-medium text-km-blue" title="Dipasangkan otomatis oleh sistem — centang lalu Approve, atau Lepas bila bukan pasangannya">
      saran
    </span>
  );
}

// ============================================================================
// Baris bertanda setoran tunai / penyesuaian
// ============================================================================

function TandaRow({ line, ctx, sel }: { line: StatementLine; ctx: Ctx; sel: Pilihan }) {
  const [busy, setBusy] = useState(false);
  const organisasi = ctx.detail.organisasi ?? [];
  const akun = ctx.detail.akun_lawan ?? [];
  const setoran = line.matched_type === TANDA_SETORAN_TUNAI;
  const viharaId = setoran ? line.setoran_vihara_id : line.penyesuaian_vihara_id;
  const org = organisasi.find((o) => o.id === viharaId);
  const akunNama = akun.find((a) => a.code === line.penyesuaian_account_code)?.name;

  async function batal() {
    setBusy(true);
    ctx.error(null);
    try {
      if (setoran) await batalkanSetoranTunai(ctx.runId, line.id);
      else await batalkanPenyesuaian(ctx.runId, line.id);
      ctx.toast("Penandaan dibatalkan");
      ctx.reload();
    } catch (err) {
      ctx.error(errMsg(err, "Gagal membatalkan penandaan"));
    } finally {
      setBusy(false);
    }
  }

  async function batalApproveTanda() {
    setBusy(true);
    try {
      await batalkanApprove(ctx, line);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-2 border-b border-km-border px-3 py-2 last:border-b-0">
      <div className="flex min-w-0 items-center gap-2">
        <Centang line={line} sel={sel} />
        <div className="min-w-0">
        <p className="truncate text-[11px] text-km-ink-soft">{line.description}</p>
        <p className="text-[10px] text-km-ink-muted">
          {fmtTgl(line.date)} ·{" "}
          <span className="font-medium text-km-ink-soft">
            {setoran
              ? "Setoran kas tunai"
              : `Jurnal penyesuaian · ${line.penyesuaian_account_code ?? ""}${akunNama ? ` ${akunNama}` : ""}`}
          </span>
          {org ? ` · ${org.name}` : ""}
        </p>
        </div>
      </div>
      <div className="flex flex-shrink-0 items-center gap-1.5">
        <StatusPasangan line={line} persisted />
        <AmountText direction={lineDirection(line)} amount={lineAmount(line)} />
        {line.approved_at
          ? ctx.canApprove && (
              <LepasButton label="Batalkan" title="Batalkan approve — jurnalnya dibalik" busy={busy} onClick={batalApproveTanda} />
            )
          : ctx.canMatch && <LepasButton label="Lepas" title="Batalkan penandaan" busy={busy} onClick={batal} />}
      </div>
    </div>
  );
}

/** Baris koran yang dicocokkan ke dokumen yang kini tidak ada lagi. */
function YatimRow({ line, ctx }: { line: StatementLine; ctx: Ctx }) {
  const [busy, setBusy] = useState(false);
  async function lepas() {
    setBusy(true);
    ctx.error(null);
    try {
      await unmatchLine(ctx.runId, line.id);
      ctx.toast("Pasangan dilepas");
      ctx.reload();
    } catch (err) {
      ctx.error(errMsg(err, "Gagal melepas pasangan"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex items-center justify-between gap-2 border-b border-km-border px-3 py-2 last:border-b-0">
      <div className="min-w-0">
        <p className="truncate text-[11px] text-km-ink-soft">{line.description}</p>
        <p className="text-[10px] text-km-red">{fmtTgl(line.date)} · dokumen pasangannya sudah tidak ada</p>
      </div>
      <div className="flex flex-shrink-0 items-center gap-1.5">
        <AmountText direction={lineDirection(line)} amount={lineAmount(line)} />
        {ctx.canMatch && <LepasButton label="Lepas" title="Lepas pasangan ini" busy={busy} onClick={lepas} />}
      </div>
    </div>
  );
}

// ============================================================================
// Baris koran yang belum cocok — saran, setoran tunai, + jurnal, hapus
// ============================================================================

function UnmatchedKoranRow({ line, ctx }: { line: StatementLine; ctx: Ctx }) {
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionCandidate[] | null>(null);
  const [loadingSug, setLoadingSug] = useState(false);
  const [modal, setModal] = useState<"setoran" | "penyesuaian" | null>(null);
  const masuk = lineDirection(line) === "masuk";
  const adaOrganisasi = (ctx.detail.organisasi ?? []).length > 0;

  async function handleDelete() {
    const ya = await dialog.confirm({
      title: "Hapus item rekening koran",
      message: "Item ini dihapus dari rekonsiliasi dan tidak bisa dikembalikan.",
      confirmLabel: "Hapus",
      tone: "danger",
    });
    if (!ya) return;
    setBusy(true);
    ctx.error(null);
    try {
      await deleteStatementLine(ctx.runId, line.id);
      ctx.toast("Item rekening koran dihapus");
      ctx.reload();
    } catch (err) {
      ctx.error(errMsg(err, "Gagal menghapus item"));
    } finally {
      setBusy(false);
    }
  }

  async function loadSuggestions() {
    if (suggestions) {
      setSuggestions(null); // toggle tutup
      return;
    }
    setLoadingSug(true);
    ctx.error(null);
    try {
      const r = await getSuggestions(ctx.runId, line.id);
      setSuggestions(r.candidates.slice(0, 3));
    } catch (err) {
      ctx.error(errMsg(err, "Gagal memuat saran"));
    } finally {
      setLoadingSug(false);
    }
  }

  // Baris dari file bank adalah bukti, jadi hanya yang diketik manual yang bisa
  // dihapus — kecuali di server latihan.
  const bolehHapus = ctx.canImport && (line.source === "manual" || ctx.modeLatihan);

  async function pickCandidate(c: SuggestionCandidate) {
    setBusy(true);
    ctx.error(null);
    try {
      await matchLine(ctx.runId, { line_id: line.id, matched_type: c.system.type, matched_id: c.system.id });
      ctx.toast("Item koran berhasil di-match manual");
      ctx.reload();
    } catch (err) {
      ctx.error(errMsg(err, "Gagal match manual"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-km-border last:border-b-0">
      <div className="px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[11px] text-km-ink-soft" title={line.description}>{line.description}</p>
            <p className="text-[10px] text-km-ink-muted">{fmtTgl(line.date)}</p>
          </div>
          <AmountText direction={lineDirection(line)} amount={lineAmount(line)} />
        </div>
        {(ctx.canMatch || bolehHapus) && (
          <div className="mt-1 flex flex-wrap items-center justify-end gap-1">
            {ctx.canMatch && (
              <>
                <Button size="sm" disabled={loadingSug || busy} onClick={loadSuggestions}>
                  {loadingSug ? "…" : "Saran"}
                </Button>
                {masuk && adaOrganisasi && (
                  <Button size="sm" disabled={busy} onClick={() => setModal("setoran")} title="Uang masuk ini setoran dari kas tunai organisasi">
                    Setoran tunai
                  </Button>
                )}
                {adaOrganisasi && (
                  <Button size="sm" disabled={busy} onClick={() => setModal("penyesuaian")} title="Biaya admin, bunga, atau mutasi lain tanpa dokumen di aplikasi">
                    + Jurnal
                  </Button>
                )}
              </>
            )}
            {bolehHapus && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDelete}
                title="Hapus item"
                aria-label={`Hapus item ${line.description}`}
                className="rounded px-1 text-[13px] text-km-ink-muted hover:text-km-red"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>
      {suggestions && (
        <div className="space-y-1 border-t border-dashed border-km-border bg-km-panel-soft px-3 py-2">
          {suggestions.length === 0 ? (
            <p className="text-[10.5px] text-km-ink-muted">
              Tidak ada kandidat yang cocok. Kalau memang tidak ada dokumennya di aplikasi (mis. biaya admin), pakai + Jurnal.
            </p>
          ) : (
            suggestions.map((c, i) => (
              <button
                key={`${c.system.type}-${c.system.id}-${i}`}
                type="button"
                disabled={busy}
                onClick={() => pickCandidate(c)}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-km-border bg-km-panel px-2 py-1.5 text-left hover:border-km-accent"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11px] text-km-ink">{c.system.name}</p>
                  <p className="text-[10px] text-km-ink-muted">
                    {fmtTgl(c.system.date)}<Terbawa row={c.system} /> · {c.reasons.join(" · ")}
                  </p>
                </div>
                <div className="flex flex-shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-km-blue-soft px-1.5 py-0.5 text-[10px] font-semibold text-km-blue">
                    {confidenceLabel(c.confidence)}
                  </span>
                  <AmountText direction={c.system.direction} amount={c.system.amount} />
                </div>
              </button>
            ))
          )}
        </div>
      )}
      {modal && (
        <TandaModal
          mode={modal}
          line={line}
          ctx={ctx}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

// ============================================================================
// Modal: tandai setoran tunai / jurnal penyesuaian
// ============================================================================

function TandaModal({
  mode,
  line,
  ctx,
  onClose,
}: {
  mode: "setoran" | "penyesuaian";
  line: StatementLine;
  ctx: Ctx;
  onClose: () => void;
}) {
  const organisasi: OrganisasiOption[] = useMemo(() => ctx.detail.organisasi ?? [], [ctx.detail.organisasi]);
  const akunLawan: AkunLawan[] = useMemo(() => ctx.detail.akun_lawan ?? [], [ctx.detail.akun_lawan]);
  const masuk = lineDirection(line) === "masuk";
  const run = ctx.detail.run;

  const [viharaId, setViharaId] = useState<number | null>(organisasi.length === 1 ? organisasi[0].id : null);
  const [akun, setAkun] = useState<string | null>(
    !masuk && akunLawan.some((a) => a.code === "6200") ? "6200" : null,
  );
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Uang masuk: pendapatan dulu; uang keluar: beban dulu. Uang masuk dari
  // kas tunai lewat Setoran tunai, bukan penyesuaian.
  const kelompokAkun = useMemo(() => {
    const urutan = masuk
      ? ["revenue", "liability", "asset", "equity", "expense"]
      : ["expense", "asset", "liability", "equity", "revenue"];
    const pakai = akunLawan.filter((a) => !(masuk && a.code === "1115"));
    const lain = pakai.filter((a) => !urutan.includes(a.type));
    return [
      ...urutan.map((t) => ({ label: TIPE_AKUN[t] ?? t, akun: pakai.filter((a) => a.type === t) })),
      { label: "Lainnya", akun: lain },
    ].filter((k) => k.akun.length > 0);
  }, [akunLawan, masuk]);

  const akunTerpilih = akunLawan.find((a) => a.code === akun);
  const akunBank = run.account_code ? `${run.account_code} ${run.bank_label}` : run.bank_label;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (viharaId == null) {
      setErr("Pilih organisasinya.");
      return;
    }
    if (mode === "penyesuaian" && !akun) {
      setErr("Pilih akun lawannya.");
      return;
    }
    setPending(true);
    setErr(null);
    try {
      if (mode === "setoran") {
        await tandaiSetoranTunai(ctx.runId, line.id, viharaId);
        ctx.toast("Ditandai sebagai setoran kas tunai");
      } else {
        await tandaiPenyesuaian(ctx.runId, line.id, { vihara_id: viharaId, account_code: akun! });
        ctx.toast("Ditandai untuk jurnal penyesuaian");
      }
      onClose();
      ctx.reload();
    } catch (error) {
      setErr(errMsg(error, "Gagal menyimpan penandaan"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={mode === "setoran" ? "Tandai setoran kas tunai" : "Buat jurnal penyesuaian"}
      onClose={onClose}
      onSubmit={submit}
      testId="tanda-modal"
      footer={
        <>
          <Button type="button" onClick={onClose}>Batal</Button>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? "Menyimpan…" : "Simpan"}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg border border-km-border bg-km-panel-soft px-3 py-2">
          <p className="truncate text-[12px] text-km-ink">{line.description}</p>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-km-ink-muted">{fmtTgl(line.date)} · {masuk ? "uang masuk" : "uang keluar"}</span>
            <AmountText direction={lineDirection(line)} amount={lineAmount(line)} />
          </div>
        </div>

        <Field label="Organisasi" hint={mode === "setoran" ? "Kas tunai organisasi yang disetor ke rekening." : "Organisasi yang menanggung / menerima mutasi ini."}>
          <Select
            value={viharaId ?? ""}
            onChange={(e) => setViharaId(e.target.value ? Number(e.target.value) : null)}
            aria-label="Organisasi"
          >
            <option value="">— Pilih organisasi —</option>
            {organisasi.map((o) => (
              <option key={o.id} value={o.id}>{o.code} · {o.name}</option>
            ))}
          </Select>
        </Field>

        {mode === "penyesuaian" && (
          <Field label="Akun lawan" hint="Mis. 6200 Beban Bank untuk biaya admin. Akun rekening bank tidak bisa dipilih — pakai Transfer antar rekening.">
            <Select value={akun ?? ""} onChange={(e) => setAkun(e.target.value || null)} aria-label="Akun lawan">
              <option value="">— Pilih akun —</option>
              {kelompokAkun.map((k) => (
                <optgroup key={k.label} label={k.label}>
                  {k.akun.map((a) => (
                    <option key={a.code} value={a.code}>{a.code} · {a.name}</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        )}

        <div className="rounded-lg border border-km-blue-soft bg-km-blue-soft px-3 py-2 text-[11px] leading-relaxed text-km-blue-ink">
          {mode === "setoran" ? (
            <>Jurnal: <strong>Dr {akunBank}</strong> / <strong>Kr 1115 Kas Tunai</strong>.</>
          ) : masuk ? (
            <>Jurnal: <strong>Dr {akunBank}</strong> / <strong>Kr {akunTerpilih ? `${akunTerpilih.code} ${akunTerpilih.name}` : "akun lawan"}</strong>.</>
          ) : (
            <>Jurnal: <strong>Dr {akunTerpilih ? `${akunTerpilih.code} ${akunTerpilih.name}` : "akun lawan"}</strong> / <strong>Kr {akunBank}</strong>.</>
          )}{" "}
          Bertanggal sesuai rekening koran, dibuat saat rekonsiliasi diselesaikan. Sebelum itu penandaan masih bisa dibatalkan.
        </div>

        {err && (
          <p className="rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink">{err}</p>
        )}
      </div>
    </Modal>
  );
}

// ============================================================================
// Footer — info matching + selesaikan rekonsiliasi
// ============================================================================

function CompleteBar({
  run,
  posisi,
  editable,
  onCompleted,
  onError,
}: {
  run: RunDetail["run"];
  posisi: PosisiSaldo | null;
  editable: boolean;
  onCompleted: () => void;
  onError: (msg: string | null) => void;
}) {
  // Saldo akhir rekening koran dibaca dari file yang diunggah — tidak diketik.
  const closing = run.bank_closing_balance != null ? num(run.bank_closing_balance) : null;
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [catatan, setCatatan] = useState("");
  const [pending, setPending] = useState(false);
  const completed = run.status === "completed";
  const akhir = fmtTgl(run.period_end ?? "");

  const masukBelum = num(posisi?.belum_di_koran_masuk ?? 0);
  const keluarBelum = num(posisi?.belum_di_koran_keluar ?? 0);
  const buku = num(posisi?.saldo_buku_akhir ?? 0);
  const disesuaikan = closing != null ? closing + masukBelum - keluarBelum : null;
  const selisih = disesuaikan != null ? Math.round((disesuaikan - buku) * 100) / 100 : null;
  const adaSelisih = selisih != null && Math.abs(selisih) >= 1;
  const bisaSelesai =
    editable && closing != null && (!adaSelisih || (konfirmasi && catatan.trim() !== ""));

  async function handleComplete() {
    if (closing == null) return;
    setPending(true);
    onError(null);
    try {
      await completeRun(run.id, adaSelisih ? { konfirmasi_selisih: true, notes: catatan.trim() } : {});
      onCompleted();
    } catch (err) {
      onError(errMsg(err, "Gagal menyelesaikan rekonsiliasi"));
    } finally {
      setPending(false);
    }
  }

  // Run selesai: tampilkan hasil yang tersimpan.
  const sSistem = run.system_balance != null ? num(run.system_balance) : null;
  const sKoran = run.bank_closing_balance != null ? num(run.bank_closing_balance) : null;
  const sSesuai = run.adjusted_balance != null ? num(run.adjusted_balance) : sKoran;
  const sSelisih = sSistem != null && sSesuai != null ? sSesuai - sSistem : null;

  return (
    <Card>
      <div className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 rounded-lg border border-km-blue-soft bg-km-blue-soft px-3 py-2.5 text-[11px] leading-relaxed text-km-blue-ink lg:max-w-[560px]">
          Pencocokan otomatis berdasarkan <strong>jumlah sama</strong> dan{" "}
          <strong>tanggal terdekat (±3 hari)</strong>. Transfer dari KalyanaMitta dicocokkan lewat{" "}
          <strong>kode group</strong> (mis. GRP-26120001) di berita transfer. Mutasi koran tanpa dokumen di
          aplikasi ditandai <strong>Setoran tunai</strong> atau <strong>+ Jurnal</strong> (biaya admin, bunga).
          Centang pasangan yang benar lalu <strong>Approve</strong>: jurnal settlement KM, setoran tunai, dan
          penyesuaian langsung diposting. Approve bisa dibatalkan (jurnalnya dibalik).
          <br />
          <strong>Selesaikan Rekonsiliasi</strong> untuk menutup bulan: <strong>saldo akhir rekening koran</strong>{" "}
          (disesuaikan dengan transaksi aplikasi yang belum muncul di bank) harus sama dengan{" "}
          <strong>saldo buku</strong> rekening per akhir bulan. Pasangan yang belum di-approve ikut di-approve, dan
          setelah selesai tidak bisa diubah lagi.
        </div>
        {completed ? (
          <div className="w-full shrink-0 text-right lg:w-[400px]" data-testid="rekon-hasil-saldo">
            <p className="text-[11px] font-medium text-km-green">✓ Rekonsiliasi selesai{run.completed_at ? ` · ${fmtTgl(run.completed_at)}` : ""}</p>
            <p className={`mt-0.5 text-[12px] font-medium ${sSelisih != null && Math.abs(sSelisih) >= 1 ? "text-km-red" : "text-km-ink-soft"}`}>
              Saldo buku: {sSistem != null ? fmtRp(sSistem) : "—"} · Saldo koran: {sKoran != null ? fmtRp(sKoran) : "—"}
              {sSesuai != null && sKoran != null && sSesuai !== sKoran ? ` (disesuaikan ${fmtRp(sSesuai)})` : ""} · Selisih:{" "}
              {sSelisih != null ? fmtRp(sSelisih) : "—"}
            </p>
            {run.notes && <p className="mt-0.5 text-[11px] text-km-ink-muted">Catatan: {run.notes}</p>}
          </div>
        ) : (
          <div className="w-full shrink-0 space-y-2 lg:w-[400px]" data-testid="rekon-cek-saldo">
            {closing != null ? (
              <div className="rounded-lg border border-km-border bg-km-panel-soft px-3 py-2" data-testid="saldo-koran">
                <p className="text-[10px] font-medium text-km-ink-soft">
                  Saldo akhir menurut rekening koran
                  {run.bank_balance_date ? ` per ${fmtTgl(run.bank_balance_date)}` : ""}
                </p>
                <p className="text-[15px] font-semibold tabular-nums text-km-ink">{fmtRp(closing)}</p>
                {run.bank_balance_file && (
                  <p className="truncate text-[10px] text-km-ink-muted" title={run.bank_balance_file}>
                    dari file {run.bank_balance_file}
                  </p>
                )}
              </div>
            ) : (
              <p className="rounded-lg border border-km-amber bg-km-amber-soft px-3 py-2 text-[11px] text-km-amber-ink" data-testid="saldo-koran-kosong">
                Saldo akhir rekening koran per {akhir} belum ada. Unggah file rekening koran yang memuat kolom{" "}
                <strong>Saldo</strong> (atau baris Saldo Akhir) — saldonya dibaca otomatis.
              </p>
            )}
            <div className="rounded-lg border border-km-border px-3 py-2 text-[11px] tabular-nums">
              <BarisSaldo label="Saldo akhir rekening koran" nilai={closing != null ? fmtRp(closing) : "—"} />
              <BarisSaldo label="+ Uang masuk di aplikasi, belum di koran" nilai={fmtRp(masukBelum)} />
              <BarisSaldo label="− Uang keluar di aplikasi, belum di koran" nilai={fmtRp(keluarBelum)} />
              <BarisSaldo label="Saldo koran disesuaikan" nilai={disesuaikan != null ? fmtRp(disesuaikan) : "—"} tebal />
              <BarisSaldo label={`Saldo buku per ${akhir}`} nilai={fmtRp(buku)} tebal />
              {posisi && num(posisi.jurnal_saat_selesai) !== 0 && (
                <p className="text-right text-[10px] text-km-ink-muted">
                  termasuk jurnal pasangan yang belum di-approve {fmtRp(num(posisi.jurnal_saat_selesai))}
                </p>
              )}
              <div className="mt-1 flex justify-between border-t border-km-border pt-1 font-semibold">
                <span>Selisih</span>
                <span className={selisih == null ? "text-km-ink-muted" : adaSelisih ? "text-km-red" : "text-km-green"} data-testid="rekon-selisih">
                  {selisih == null ? "—" : adaSelisih ? fmtRp(selisih) : "Cocok ✓"}
                </span>
              </div>
            </div>
            {posisi && posisi.saran_belum_diterapkan > 0 && (
              <p className="text-[11px] text-km-amber-ink">
                {posisi.saran_belum_diterapkan} saran belum di-approve — masih dihitung belum ada di koran. Approve dulu
                bila pasangannya benar.
              </p>
            )}
            {adaSelisih && editable && (
              <div className="space-y-1.5 rounded-lg border border-km-red-soft bg-km-red-soft px-3 py-2 text-[11px] text-km-red">
                <p>
                  Ada selisih {fmtRp(Math.abs(selisih ?? 0))}. Periksa mutasi yang belum dicocokkan. Bila tetap ingin
                  menyelesaikan, tulis alasannya.
                </p>
                <Textarea
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  rows={2}
                  placeholder="Alasan selisih (wajib)"
                  aria-label="Catatan selisih"
                />
                <label className="flex items-center gap-1.5 text-km-ink">
                  <input type="checkbox" checked={konfirmasi} onChange={(e) => setKonfirmasi(e.target.checked)} />
                  Tetap selesaikan dengan selisih
                </label>
              </div>
            )}
            <div className="flex justify-end">
              <Button variant="success" disabled={!bisaSelesai || pending} onClick={handleComplete}>
                {pending ? "Menyimpan…" : "Selesaikan Rekonsiliasi"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

function BarisSaldo({ label, nilai, tebal = false }: { label: string; nilai: string; tebal?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${tebal ? "font-semibold text-km-ink" : "text-km-ink-soft"}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{nilai}</span>
    </div>
  );
}
