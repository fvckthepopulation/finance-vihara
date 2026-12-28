import { api } from "./api";

/** Dashboard: tab Ringkasan (/api/dashboard) dan tab Donasi (/api/dashboard/donasi). */

export type PeriodeDashboard = {
  mode: "ytd" | "bulan";
  year: number;
  month: number;
  vihara_id: number | null;
};

export type Angka = { total: number; count: number };
type Menunggu = { jumlah: number; total: number };

export type AsalKey = "platform" | "transfer" | "tunai" | "lainnya";

/** Total penerimaan & pengeluaran dihitung dari jurnal, sama dengan Laporan Keuangan. */
export type DashboardSummary = {
  penerimaan: Angka & {
    by_channel: Record<AsalKey, Angka>;
    by_category: (Angka & { category: string; label: string })[];
    /** Donasi belum teridentifikasi — belum diakui sebagai pendapatan. */
    suspense: Angka;
  };
  /** komisi_km = bagian dari total yang berupa komisi KalyanaMitta. */
  pengeluaran: Angka & { komisi_km?: number; by_dana: (Angka & { dana: string })[] };
  selisih: number;
  /** Selalu 12 bulan pada tahun yang dipilih. */
  tren: { bulan: number; masuk: number; keluar: number }[];
  /** Per hari ini, tidak mengikuti periode; null = akun tidak berizin. */
  saldo_kas: { total: number; per: string } | null;
  perlu_dikerjakan: {
    /** total = neto; bila ada potongan yang belum diketahui, komisi null dan total = nilai donasi. */
    di_km: (Menunggu & { donasi?: number; komisi?: number | null }) | null;
    /** total = neto, sebesar uang yang masuk rekening. */
    ditransfer: Menunggu | null;
    persetujuan: number | null;
  };
};

export type DashboardDonasi = {
  total: number;
  jumlah: number;
  rata_rata: number;
  donatur: number;
  tanpa_nama: number;
  suspense: Angka;
  posisi_km: Record<"paid" | "ditransfer" | "settled", Menunggu>;
  /** ke = bulan (setahun) atau tanggal (satu bulan). */
  tren: { ke: number; total: number; jumlah: number }[];
  asal: (Angka & { key: AsalKey })[];
  kategori: (Angka & { key: string; label: string })[];
  jumlah_program: number;
  program: (Angka & { label: string })[];
  terbaru: {
    id: number;
    tanggal: string;
    donatur: string | null;
    program: string;
    asal: AsalKey;
    total: number;
  }[];
};

export const LABEL_ASAL: Record<AsalKey, string> = {
  platform: "KalyanaMitta",
  transfer: "Transfer bank",
  tunai: "Tunai",
  lainnya: "Lainnya",
};

function qs(p: PeriodeDashboard): string {
  const sp = new URLSearchParams({ mode: p.mode, year: String(p.year) });
  if (p.mode === "bulan") sp.set("month", String(p.month));
  if (p.vihara_id != null) sp.set("vihara_id", String(p.vihara_id));
  return sp.toString();
}

export const getDashboardSummary = (p: PeriodeDashboard) =>
  api<DashboardSummary>(`/api/dashboard?${qs(p)}`);

export const getDashboardDonasi = (p: PeriodeDashboard) =>
  api<DashboardDonasi>(`/api/dashboard/donasi?${qs(p)}`);
