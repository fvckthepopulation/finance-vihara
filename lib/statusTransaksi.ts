// ============================================================================
// Status transaksi — satu daftar untuk penerimaan DAN pengeluaran.
//
// Keduanya melewati siklus yang sama (FV-20/FV-21): draft → diajukan →
// disetujui/ditolak, plus pembatalan sesudah posted. Sebelumnya tiap modul
// punya daftarnya sendiri, dan yang penerimaan masih berisi tiga keadaan lama
// dengan label berbeda ("Diposting" vs "Disetujui") — layar yang sama jadi
// menyebut keadaan yang sama dengan dua nama.
// ============================================================================

export type StatusTransaksi =
  | "draft"
  | "submitted"
  | "posted"
  | "rejected"
  | "cancelled";

/** Label siklus draft → pengajuan → persetujuan, sesuai nama di laporan QC. */
export const STATUS_LABEL: Record<StatusTransaksi, string> = {
  draft: "Draft",
  submitted: "Menunggu Persetujuan",
  posted: "Disetujui",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

export const STATUS_TONE: Record<
  StatusTransaksi,
  "neutral" | "info" | "warn" | "success" | "danger"
> = {
  draft: "neutral",
  submitted: "warn",
  posted: "success",
  rejected: "danger",
  cancelled: "danger",
};

/**
 * Status donasi KalyanaMitta (penerimaan auto_credit). Dokumennya selalu
 * posted, tapi uangnya baru diterima vihara setelah transfer KM direkonsiliasi
 * — jadi daftar menampilkan status ini, bukan "Disetujui".
 */
export type KmStatus = "paid" | "ditransfer" | "settled";

export const KM_STATUS_LABEL: Record<KmStatus, string> = {
  paid: "Di KalyanaMitta",
  ditransfer: "Ditransfer KM",
  settled: "Settled",
};

/**
 * Warnanya sama dengan di aplikasi KalyanaMitta Finance: biru = uang masih di
 * KM, ungu = sudah ditransfer, hijau hanya bila sudah diterima organisasi.
 */
export const KM_STATUS_TONE: Record<KmStatus, "info" | "purple" | "success"> = {
  paid: "info",
  ditransfer: "purple",
  settled: "success",
};

export const KM_STATUS_TITLE: Record<KmStatus, string> = {
  paid: "Umat sudah membayar, uangnya masih dipegang KalyanaMitta (akun 1160).",
  ditransfer: "KalyanaMitta sudah mentransfer. Cocokkan di Rekonsiliasi Bank lalu selesaikan rekonsiliasinya.",
  settled: "Transfer KalyanaMitta sudah cocok di rekening koran.",
};

/** Masih boleh diubah/dihapus/diajukan pembuatnya (FV-44). */
export const bisaDilanjutkan = (status: StatusTransaksi): boolean =>
  status === "draft" || status === "rejected";
