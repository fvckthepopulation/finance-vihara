/**
 * Format tanggal untuk ditampilkan.
 *
 * Sengaja TIDAK memakai `new Date(...)`. Nilai dari API berbentuk
 * "2026-11-12T00:00:00+07:00" atau "2026-11-12"; kalau diserahkan ke Date
 * lalu di-`toLocaleDateString`, hasilnya bergantung zona waktu peramban —
 * `new Date("2026-11-12")` dibaca sebagai tengah malam UTC, sehingga di zona
 * yang lebih barat tampil menjadi 11 November. Tanggal transaksi adalah
 * tanggal kalender, bukan titik waktu, jadi bagiannya cukup dipotong dan
 * disusun ulang.
 */
export function fmtTanggal(nilai: string | null | undefined): string {
  if (!nilai) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nilai);
  if (!m) return nilai;
  const [, tahun, bulan, hari] = m;
  return `${hari}-${bulan}-${tahun}`;
}

/**
 * "17-11-2026 14.05" dari ISO datetime. Berbeda dengan `fmtTanggal`, ini
 * titik waktu, jadi dikonversi ke waktu lokal peramban (WIB).
 */
export function fmtTanggalWaktu(nilai: string | null | undefined): string {
  if (!nilai) return "—";
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return fmtTanggal(nilai);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

/** Tanggal hari ini (lokal) dalam format tampilan "dd-mm-yyyy". */
export function fmtHariIni(): string {
  return fmtTanggal(new Date().toLocaleDateString("en-CA"));
}

export const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
