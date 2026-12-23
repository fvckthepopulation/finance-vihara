import { api, API_URL, getToken, Paginated } from "./api";

// Riwayat gabungan semua transaksi (penerimaan + pengeluaran) — /api/transactions.

export type TransactionTipe = "Penerimaan" | "Pengeluaran";
export type TransactionSource = "km" | "manual";
/**
 * Asal baris. Dua yang terakhir hanya muncul di mode laporan (FV-88):
 * pemakaian kas kecil dan jurnal manual ke akun pendapatan/beban.
 */
export type TransactionRowSource = TransactionSource | "kas_kecil" | "jurnal_manual";

/** Label kolom Sumber di laporan & Excel. */
export function labelSumber(source: TransactionRowSource): string {
  switch (source) {
    case "km":
      return "KM";
    case "kas_kecil":
      return "Kas Kecil";
    case "jurnal_manual":
      return "Jurnal Manual";
    default:
      return "Manual";
  }
}
export type TransactionStatus =
  | "draft"
  | "submitted"
  | "posted"
  | "rejected"
  | "cancelled";

export type TransactionRow = {
  id: number;
  tipe: TransactionTipe;
  code: string;
  date: string;
  /** Nama transaksi — bisa null (mis. penerimaan manual tanpa nama). */
  name: string | null;
  category: string;
  category_label: string;
  amount: number | string;
  method: string;
  source: TransactionRowSource;
  status: TransactionStatus;
  /** Status donasi KalyanaMitta untuk penerimaan `source: "km"`; null selain itu. */
  km_status?: "paid" | "ditransfer" | "settled" | null;
  /** Kelompok program KM dan nama sesi aslinya; null selain penerimaan KM. */
  km_program?: string | null;
  km_session?: string | null;
  /**
   * Donasi atau komisi KalyanaMitta: server menolak pembatalannya dari daftar
   * transaksi. Dibatalkan lewat menu Rekonsiliasi.
   */
  dikelola_km?: boolean;
  counterparty: string | null;
  description: string | null;
  vihara_id: number | null;
  /** Nama vihara pemilik baris — untuk tabel lintas-vihara. */
  vihara_name?: string | null;
  /** Rekening sumber/tujuan; `bank_label` sudah siap tampil ("BCA 6280-…"). */
  bank_account_id?: number | null;
  bank_label?: string | null;
  /** Ada lampiran bukti (kuitansi/invoice) yang bisa dibuka. */
  has_attachment?: boolean;
  /** Terisi bila transaksi sudah dibatalkan lewat jurnal pembalik. */
  voided_at?: string | null;
  void_reason?: string | null;
  /** Jejak siklus draft → pengajuan → persetujuan. */
  submitted_at?: string | null;
  submitted_by?: string | null;
  submitted_by_user_id?: number | null;
  rejected_at?: string | null;
  reject_reason?: string | null;
  /** Pembuat & pemosting — terisi untuk baris jurnal manual (FV-88). */
  created_by?: string | null;
  posted_by?: string | null;
  /**
   * Referensi eksternal — untuk `source: "km"` berisi ref donasi KalyanaMitta
   * (dipakai link drill-down "KM ↗"). Opsional: backend pra-Phase 7 belum
   * mengirim field ini; link tidak dirender bila absen.
   */
  reference?: string | null;
};

// Nominal bisa datang sebagai string desimal ("6925000.00") dari Laravel.
export type TransactionTotals = {
  masuk: number | string;
  keluar: number | string;
  count: number;
};

export type TransactionsResponse = Paginated<TransactionRow> & {
  totals: TransactionTotals;
};

export type ListTransactionsParams = {
  search?: string;
  tipe?: TransactionTipe | "";
  category?: string;
  from?: string;
  to?: string;
  sumber?: TransactionSource | "";
  status?: TransactionStatus | "";
  vihara_id?: number | null;
  /** Saring per yayasan (FV-80). */
  entity_id?: number | null;
  /** Saring menurut pengaju (id pengguna). */
  submitted_by?: number | null;
  /**
   * Mode laporan (FV-88): ikut memuat pemakaian kas kecil dan jurnal manual
   * ke akun pendapatan/beban, supaya total sama dengan buku besar. Hanya
   * berlaku bersama `status: "posted"`.
   */
  laporan?: boolean;
  page?: number;
  per_page?: number;
};

function buildQuery(params: ListTransactionsParams): URLSearchParams {
  const sp = new URLSearchParams();
  if (params.submitted_by != null) sp.set("submitted_by", String(params.submitted_by));
  if (params.search) sp.set("search", params.search);
  if (params.tipe) sp.set("tipe", params.tipe);
  if (params.category) sp.set("category", params.category);
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.sumber) sp.set("sumber", params.sumber);
  if (params.status) sp.set("status", params.status);
  if (params.vihara_id != null) sp.set("vihara_id", String(params.vihara_id));
  if (params.entity_id != null) sp.set("entity_id", String(params.entity_id));
  if (params.laporan) sp.set("laporan", "1");
  if (params.page) sp.set("page", String(params.page));
  if (params.per_page) sp.set("per_page", String(params.per_page));
  return sp;
}

export function listTransactions(
  params: ListTransactionsParams = {},
): Promise<TransactionsResponse> {
  const sp = buildQuery(params);
  return api<TransactionsResponse>(
    `/api/transactions${sp.toString() ? `?${sp}` : ""}`,
  );
}

/**
 * Daftar per modul — Daftar Pengeluaran dan Daftar Penerimaan (FV-38).
 *
 * Datanya sama dengan /api/transactions, izinnya tidak: daftar penerimaan
 * cukup butuh `penerimaan.view` dan daftar pengeluaran `pembayaran.view`,
 * bukan `transaksi.view` (menu Semua Transaksi). Server menjaganya per
 * `tipe`, jadi izin satu modul tidak membuka modul yang lain — karena itu
 * `tipe` wajib di sini.
 */
export function listDaftarTransaksi(
  params: ListTransactionsParams & { tipe: TransactionTipe },
): Promise<TransactionsResponse> {
  const sp = buildQuery(params);
  return api<TransactionsResponse>(`/api/daftar-transaksi?${sp}`);
}

/**
 * Antrean persetujuan — data yang sama, endpoint terpisah.
 *
 * /api/transactions dijaga izin `transaksi.view` (FV-28, menu Semua
 * Transaksi). Role yang hanya boleh MENYETUJUI tidak otomatis punya izin itu,
 * jadi layar Persetujuan memakai /api/approvals yang menerima
 * `transaksi.view` ATAU `pembayaran.approve` ATAU `penerimaan.approve`.
 */
export function listApprovals(
  params: ListTransactionsParams = {},
): Promise<TransactionsResponse> {
  const sp = buildQuery(params);
  return api<TransactionsResponse>(`/api/approvals${sp.toString() ? `?${sp}` : ""}`);
}

/** Unduh CSV riwayat transaksi dengan filter yang sama seperti daftar. */
/**
 * Ambil lampiran bukti sebuah baris transaksi. Endpointnya berbeda per tipe,
 * dan dua-duanya dijaga hirarki vihara di server — berkasnya tidak duduk di
 * folder publik, jadi tidak bisa dibuka dengan <a href> polos.
 */
export async function fetchTransactionAttachment(
  row: Pick<TransactionRow, "id" | "tipe">,
): Promise<Blob> {
  const modul = row.tipe === "Pengeluaran" ? "pembayaran" : "penerimaan";
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}/api/${modul}/${row.id}/attachment`, { headers });
  if (!res.ok) throw new Error(`Gagal membuka lampiran (HTTP ${res.status})`);
  return res.blob();
}

/**
 * Batalkan transaksi terposting. Server menulis jurnal pembalik dan
 * menyimpan alasannya; barisnya tidak dihapus, hanya ditandai dibatalkan.
 */
export async function voidTransaction(
  row: Pick<TransactionRow, "id" | "tipe">,
  reason: string,
): Promise<void> {
  const modul = row.tipe === "Pengeluaran" ? "pembayaran" : "penerimaan";
  await api(`/api/${modul}/${row.id}/void`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function exportTransactionsCsv(
  params: ListTransactionsParams = {},
): Promise<Blob> {
  const sp = buildQuery(params);
  const headers = new Headers({ Accept: "text/csv" });
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(
    `${API_URL}/api/transactions/export${sp.toString() ? `?${sp}` : ""}`,
    { headers },
  );
  if (!res.ok) throw new Error(`Gagal export CSV (HTTP ${res.status})`);
  return res.blob();
}
