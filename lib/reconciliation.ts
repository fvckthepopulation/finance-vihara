import type { RincianPiutangKm } from "./transferKm";
import { api, API_URL, getToken } from "./api";

// ============================================================================
// Rekonsiliasi — Piutang KalyanaMitta (1160), rekening bank, dan suspense (2310).
// Kontrak baru (Phase 6) — menggantikan kontrak lama berbasis account_code.
// ============================================================================

export type RunStatus = "in_progress" | "completed";

export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  in_progress: "Sedang berjalan",
  completed: "Selesai",
};

export type ReconciliationRun = {
  id: number;
  code: string;
  bank_account_id: number;
  bank_label: string;
  period_month: string; // "2026-07"
  status: RunStatus;
  statement_count: number;
  matched_count: number;
  system_count: number;
  /** Saldo akhir rekening koran — dibaca dari file yang diunggah, bukan diketik. */
  bank_closing_balance: string | number | null;
  /** Tanggal saldo akhir itu (mutasi terakhir di file s/d akhir periode). */
  bank_balance_date?: string | null;
  /** Nama file sumber saldo akhir. */
  bank_balance_file?: string | null;
  completed_at: string | null;
  /** Saldo buku/sistem — opsional, tersedia di detail run. */
  system_balance?: string | number | null;
  /** Saldo koran disesuaikan (koran + masuk − keluar belum di bank) — run selesai. */
  adjusted_balance?: string | number | null;
  /** Akhir periode 'Y-m-d' — tersedia di detail run. */
  period_end?: string;
  /** Akun COA rekening — tersedia di detail run. */
  account_code?: string | null;
  notes?: string | null;
};

export type ReconciliationBankSummary = {
  bank_account_id: number;
  bank_label: string;
  saldo_buku: string | number;
  last_completed_month: string | null;
  last_run_id: number | null;
  /** null/"none" = belum pernah rekonsiliasi. */
  last_run_status: RunStatus | "none" | null;
};

export type ReconciliationSummary = {
  runs: ReconciliationRun[];
  banks: ReconciliationBankSummary[];
};

export const getReconciliationSummary = (viharaId?: number | null) => {
  const sp = new URLSearchParams();
  if (viharaId != null) sp.set("vihara_id", String(viharaId));
  return api<ReconciliationSummary>(
    `/api/reconciliation${sp.toString() ? `?${sp}` : ""}`,
  );
};

/**
 * Buat run baru. Duplikat (bank+periode) → 422 dengan payload {message, run_id};
 * gunakan `createOrOpenRun` untuk perilaku "buka run yang sudah ada".
 */
export const createRun = (payload: { bank_account_id: number; period_month: string }) =>
  api<ReconciliationRun>(`/api/reconciliation`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

/** Periode bulan berjalan, format "YYYY-MM" (timezone lokal). */
export const currentPeriodMonth = () =>
  new Date().toLocaleDateString("en-CA").slice(0, 7);

async function bukaRun(bankAccountId: number, bulan: string): Promise<{ id: number; selesai: boolean }> {
  try {
    const run = await createRun({ bank_account_id: bankAccountId, period_month: bulan });
    return { id: run.id, selesai: false };
  } catch (e) {
    const err = e as Error & { status?: number; payload?: { run_id?: number; run_status?: string } };
    if (err.status === 422 && err.payload?.run_id) {
      return { id: err.payload.run_id, selesai: err.payload.run_status === "completed" };
    }
    throw e;
  }
}

/**
 * Buat run untuk bulan berjalan; bila sudah ada (422 + run_id) kembalikan id
 * run yang sudah ada agar UI langsung navigate ke sana.
 */
export async function createOrOpenRun(bankAccountId: number): Promise<number> {
  return (await bukaRun(bankAccountId, currentPeriodMonth())).id;
}

/**
 * Run untuk mencocokkan satu transfer KM: bulan tanggal transfernya, karena
 * mutasinya ada di rekening koran bulan itu. Bila bulan itu sudah selesai
 * direkonsiliasi, uangnya baru masuk sesudahnya, jadi buka bulan berjalan.
 */
export async function bukaRunTransfer(bankAccountId: number, tanggalTransfer: string): Promise<number> {
  const bulan = tanggalTransfer.slice(0, 7);
  const run = await bukaRun(bankAccountId, bulan);
  return run.selesai && bulan < currentPeriodMonth() ? createOrOpenRun(bankAccountId) : run.id;
}

// ---------------------------------------------------------------------------
// Detail run
// ---------------------------------------------------------------------------

export type StatementLine = {
  id: number;
  date: string;
  description: string;
  debit: string | number; // masuk (konvensi penyimpanan)
  credit: string | number; // keluar
  source: string; // "manual" | "import"
  status: string; // "unmatched" | "matched"
  matched_type: string | null;
  matched_id: number | null;
  /** Penanda tanpa dokumen (matched_type "setoran_tunai" / "penyesuaian"). */
  setoran_vihara_id?: number | null;
  penyesuaian_account_code?: string | null;
  penyesuaian_vihara_id?: number | null;
  /** Jurnal yang lahir dari penanda — terisi setelah di-approve. */
  journal_entry_id?: number | null;
  /** Pasangan sudah di-approve: jurnal rekonsiliasinya sudah diposting. */
  approved_at?: string | null;
};

/** Penanda baris koran yang jurnalnya dibuat saat di-approve. */
export const TANDA_SETORAN_TUNAI = "setoran_tunai";
export const TANDA_PENYESUAIAN = "penyesuaian";
export const isTanda = (l: StatementLine) =>
  l.matched_type === TANDA_SETORAN_TUNAI || l.matched_type === TANDA_PENYESUAIAN;

export type OrganisasiOption = { id: number; code: string; name: string };
export type AkunLawan = { code: string; name: string; type: string };

export type SystemRow = {
  // "penerimaan" | "pembayaran" | "petty_topup" | "km_settlement" |
  // "jurnal_baris" (transfer antar rekening / jurnal manual)
  type: string;
  id: number;
  date: string;
  name: string;
  amount: string | number;
  direction: "masuk" | "keluar";
  matched: boolean;
  matched_line_id: number | null;
  /** Dokumen periode sebelumnya yang belum tercocokkan, terbawa ke run ini. */
  carried?: boolean;
};

export type MatchedPair = {
  system: SystemRow;
  line: StatementLine;
  diff: string | number;
  status: "cocok" | "selisih";
};

export type PosisiSaldo = {
  /** Saldo buku rekening per akhir periode, termasuk jurnal yang dibuat saat selesai. */
  saldo_buku_akhir: number;
  jurnal_saat_selesai: number;
  /** Transaksi aplikasi s.d. akhir periode yang belum dipasangkan dengan koran. */
  belum_di_koran_masuk: number;
  belum_di_koran_keluar: number;
  saran_belum_diterapkan: number;
};

export type RunDetail = {
  run: ReconciliationRun;
  statement_lines: StatementLine[];
  system_rows: SystemRow[];
  preview: {
    matched: MatchedPair[];
    only_system: SystemRow[];
    only_koran: StatementLine[];
  };
  totals: {
    koran_masuk: string | number;
    koran_keluar: string | number;
    sistem_masuk: string | number;
    sistem_keluar: string | number;
  };
  /** Bahan cek saldo akhir sebelum Selesaikan (null bila run sudah selesai). */
  posisi_saldo?: PosisiSaldo | null;
  /** Organisasi pemakai rekening (untuk setoran tunai / penyesuaian). */
  organisasi?: OrganisasiOption[];
  /** Akun yang boleh jadi lawan jurnal penyesuaian. */
  akun_lawan?: AkunLawan[];
};

export const getRun = (id: number) => api<RunDetail>(`/api/reconciliation/${id}`);

export const deleteStatementLine = (runId: number, lineId: number) =>
  api<void>(`/api/reconciliation/${runId}/lines/${lineId}`, { method: "DELETE" });

export type ImportResult = {
  imported: number;
  skipped_duplicates: number;
  skipped_out_of_period: number;
  saldo_koran?: { saldo_akhir: string | number | null; tanggal: string | null; file: string | null };
  /** File tampak tidak lengkap / tidak memuat saldo. */
  peringatan?: string | null;
};

export type JenisContohKoran = "cocok" | "tidak_cocok";

/** Mode latihan: unduh contoh rekening koran (CSV) untuk run ini. Hanya
 *  membuat file — pembukuan baru berubah setelah file itu diunggah & di-approve. */
export async function unduhContohKoran(runId: number, jenis: JenisContohKoran): Promise<{ blob: Blob; nama: string }> {
  const headers = new Headers({ Accept: "application/json" });
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}/api/reconciliation/${runId}/contoh-koran?jenis=${jenis}`, { headers });
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(payload?.message ?? `HTTP ${res.status}`);
  }
  return { blob: await res.blob(), nama: `CONTOH-koran-${jenis === "cocok" ? "semua-cocok" : "ada-yang-tidak-cocok"}.csv` };
}

/** Unggah file rekening koran CSV/XLSX (multipart, field `file`) — pakai
 *  fetch mentah agar boundary multipart di-set browser (bukan Content-Type
 *  JSON). Baris yang sudah ada dilewati, jadi aman diunggah ulang. */
export async function importStatementFile(runId: number, file: File): Promise<ImportResult> {
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers({ Accept: "application/json" });
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}/api/reconciliation/${runId}/import`, {
    method: "POST",
    headers,
    body: form,
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const payload = await res.json();
      if (payload && typeof payload === "object" && "message" in payload) {
        message = String((payload as { message?: unknown }).message);
      }
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return (await res.json()) as ImportResult;
}

export const matchLine = (
  runId: number,
  payload: { line_id: number; matched_type: string; matched_id: number },
) =>
  api<{ message?: string }>(`/api/reconciliation/${runId}/match`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const unmatchLine = (runId: number, lineId: number) =>
  api<{ message?: string }>(`/api/reconciliation/${runId}/unmatch`, {
    method: "POST",
    body: JSON.stringify({ line_id: lineId }),
  });

/** Tandai baris uang masuk sebagai setoran kas tunai organisasi itu. */
export const tandaiSetoranTunai = (runId: number, lineId: number, viharaId: number) =>
  api<unknown>(`/api/reconciliation/${runId}/lines/${lineId}/setoran-tunai`, {
    method: "POST",
    body: JSON.stringify({ vihara_id: viharaId }),
  });

export const batalkanSetoranTunai = (runId: number, lineId: number) =>
  api<unknown>(`/api/reconciliation/${runId}/lines/${lineId}/setoran-tunai`, { method: "DELETE" });

/** Tandai baris tanpa dokumen (biaya admin, bunga…) dengan akun lawannya. */
export const tandaiPenyesuaian = (
  runId: number,
  lineId: number,
  payload: { vihara_id: number; account_code: string },
) =>
  api<StatementLine>(`/api/reconciliation/${runId}/lines/${lineId}/penyesuaian`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const batalkanPenyesuaian = (runId: number, lineId: number) =>
  api<StatementLine>(`/api/reconciliation/${runId}/lines/${lineId}/penyesuaian`, { method: "DELETE" });

/**
 * Approve pasangan terpilih: baris koran yang sudah berpasangan ({line_id})
 * atau saran otomatis ({line_id, matched_type, matched_id}). Jurnal yang lahir
 * dari rekonsiliasi (settlement KM, setoran tunai, penyesuaian) langsung
 * diposting.
 */
export type ApprovePair = { line_id: number; matched_type?: string; matched_id?: number };

export const approvePairs = (runId: number, pairs: ApprovePair[]) =>
  api<{ approved: number }>(`/api/reconciliation/${runId}/approve`, {
    method: "POST",
    body: JSON.stringify({ pairs }),
  });

/** Batalkan approve: jurnalnya dibalik, status di tempat lain dikembalikan. */
export const batalApprove = (runId: number, lineId: number, alasan: string) =>
  api<{ message?: string }>(`/api/reconciliation/${runId}/batal-approve`, {
    method: "POST",
    body: JSON.stringify({ line_id: lineId, alasan }),
  });

/** Lepas saran otomatis — tidak disarankan lagi. */
export const tolakSaran = (
  runId: number,
  payload: { line_id: number; matched_type: string; matched_id: number },
) =>
  api<{ message?: string }>(`/api/reconciliation/${runId}/tolak-saran`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const applyMatches = (runId: number) =>
  api<{ applied: number }>(`/api/reconciliation/${runId}/apply-matches`, {
    method: "POST",
  });

export type SuggestionCandidate = {
  system: SystemRow;
  diff: string | number;
  days: number;
  /** "high" | "medium" | "low" (string) — atau angka bila backend kirim skor. */
  confidence: string | number;
  reasons: string[];
};

export const getSuggestions = (runId: number, lineId: number) =>
  api<{ candidates: SuggestionCandidate[] }>(
    `/api/reconciliation/${runId}/suggestions?line_id=${lineId}`,
  );

export const completeRun = (
  runId: number,
  payload: { konfirmasi_selisih?: boolean; notes?: string },
) =>
  api<ReconciliationRun>(`/api/reconciliation/${runId}/complete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const deleteRun = (runId: number) =>
  api<void>(`/api/reconciliation/${runId}`, { method: "DELETE" });

// ---------------------------------------------------------------------------
// Piutang KalyanaMitta (1160)
// ---------------------------------------------------------------------------

/** Label status donasi KM (lama: "Escrow"). */
export type PgClearingPendingStatus = "Escrow" | "Di KalyanaMitta" | "Ditransfer KM" | "Settled";

/** paid = uang masih di KM · ditransfer = KM sudah settle, menunggu rekon · settled = cocok di rekening koran. */
export type KmDonationStatus = "paid" | "ditransfer" | "settled";

export type PgClearingPending = {
  id: number;
  date: string;
  reference: string;
  donor: string;
  name: string;
  category_label: string;
  amount: string | number;
  /** Phase 7 — status per donasi dari KM. Absen → dianggap "Escrow". */
  status?: PgClearingPendingStatus;
  status_key?: KmDonationStatus;
  /** Phase 7 — referensi donasi di KalyanaMitta (bisa sama dengan `reference`). */
  km_ref?: string | null;
  /** Kode group settlement KM bila sudah ditransfer. */
  settlement_ref?: string | null;
};

/** Phase 7 — batch settlement KM → Bank Donasi (maks. 20, terbaru dulu). */
export type PgClearingSettlement = {
  id: number;
  ref: string;
  date: string;
  gross: string | number;
  komisi: string | number;
  net: string | number;
  bank_label: string;
  donation_count: number;
  /** menunggu_rekon = KM sudah transfer, belum dicocokkan di rekonsiliasi bank. */
  status?: "menunggu_rekon" | "settled";
  status_label?: string;
  reconciled_at?: string | null;
};

export type PgClearingData = {
  period: string;
  gross: { total: string | number; count: number };
  komisi: { total: string | number; count: number };
  /** total = donasi sebelum potongan; neto = yang masuk rekening (absen di backend lama). */
  settled: { total: string | number; neto?: string | number; count: number };
  saldo_1160: string | number;
  /** Absen selama backend lama. */
  rincian_1160?: RincianPiutangKm;
  pending: PgClearingPending[];
  /** Phase 7 — absen selama backend lama; perlakukan sebagai []. */
  settlements?: PgClearingSettlement[];
};

export const getPgClearing = (params: {
  mode: "ytd" | "bulan";
  year: number;
  month?: number;
  vihara_id?: number | null;
}) => {
  const sp = new URLSearchParams({ mode: params.mode, year: String(params.year) });
  if (params.mode === "bulan" && params.month) sp.set("month", String(params.month));
  if (params.vihara_id != null) sp.set("vihara_id", String(params.vihara_id));
  return api<PgClearingData>(`/api/reconciliation/pg-clearing?${sp}`);
};

// ---------------------------------------------------------------------------
// Suspense (2310 · Dana Belum Teridentifikasi)
// ---------------------------------------------------------------------------

export type SuspenseItem = {
  id: number;
  date: string;
  amount: string | number;
  reference: string | null;
  description: string | null;
  bank_label: string | null;
  method: string | null;
};

export type SuspenseData = {
  items: SuspenseItem[];
  total: string | number;
  count: number;
};

export const getSuspense = (viharaId?: number | null) => {
  const sp = new URLSearchParams();
  if (viharaId != null) sp.set("vihara_id", String(viharaId));
  return api<SuspenseData>(
    `/api/reconciliation/suspense${sp.toString() ? `?${sp}` : ""}`,
  );
};

/** Reklasifikasi penerimaan suspense (2310) ke kategori dana yang sesuai. */
export const reklasifikasiPenerimaan = (
  penerimaanId: number,
  payload: { category: string; name?: string; source_name: string; description?: string },
) =>
  api<unknown>(`/api/penerimaan/${penerimaanId}/reklasifikasi`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
