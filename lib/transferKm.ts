import { api } from "./api";
import { num } from "./kasBank";

// ============================================================================
// Transfer dari KalyanaMitta: donasi umat − potongan KM = masuk ke rekening.
//
// Satu tempat untuk angka & kalimatnya, dipakai Dana Umat, Piutang
// KalyanaMitta, Laporan Keuangan, Konsolidasi, dan laporan cetak (layar +
// Excel), supaya penjelasannya sama di semua halaman.
// ============================================================================

type Money = string | number;

/** Isi akun 1160 pada akhir periode laporan. */
export type RincianPiutangKm = {
  /** Donasi sudah dibayar umat, belum ditransfer KM. */
  di_km: Money;
  /** Donasi (sebelum potongan) yang sudah ditransfer KM, belum dicocokkan. */
  ditransfer: Money;
  /** Potongan KM atas `ditransfer` — belum tercatat sebagai beban. */
  komisi: Money;
  /** Yang diterima di rekening atas `ditransfer`. */
  neto: Money;
  /** Sisa saldo 1160 yang bukan dari donasi KM (jurnal manual). */
  lainnya: Money;
};

export type KmTransfer = {
  id: number;
  ref: string;
  tanggal: string;
  jumlah_donasi: number;
  gross: Money;
  komisi: Money;
  neto: Money;
  /** Rekening tujuan; null = KM tidak menyebut rekening yang dikenal. */
  bank_account_id?: number | null;
  rekening: string | null;
  vihara_name: string | null;
  status: "menunggu_rekon" | "settled";
  /** Tanggal mutasi di rekening koran; null = belum dicocokkan. */
  tanggal_koran: string | null;
};

export type KmTransferResponse = {
  per: string;
  ringkasan: Omit<RincianPiutangKm, "lainnya">;
  data: KmTransfer[];
};

export function getKmTransfers(params: {
  dari: string;
  sampai: string;
  vihara_id?: number | null;
  entity_id?: number | null;
}): Promise<KmTransferResponse> {
  const sp = new URLSearchParams({ dari: params.dari, sampai: params.sampai });
  if (params.vihara_id != null) sp.set("vihara_id", String(params.vihara_id));
  if (params.entity_id != null) sp.set("entity_id", String(params.entity_id));
  return api<KmTransferResponse>(`/api/km-transfers?${sp}`);
}

export type KmTransferDonasi = {
  id: number;
  ref: string;
  tanggal: string | null;
  donatur: string | null;
  telepon: string | null;
  program: string | null;
  category: string;
  penerimaan_code: string | null;
  jumlah: Money;
};

/** Donasi di dalam satu transfer (satu group KM). */
export async function getKmTransferDonasi(id: number): Promise<KmTransferDonasi[]> {
  const r = await api<{ data: KmTransferDonasi[] }>(`/api/km-transfers/${id}/donations`);
  return r.data;
}

/** Batas tanggal periode YTD / bulan (YYYY-MM-DD). */
export function batasPeriode(mode: "ytd" | "bulan", year: number, month: number) {
  if (mode === "ytd") return { dari: `${year}-01-01`, sampai: `${year}-12-31` };
  const mm = String(month).padStart(2, "0");
  const akhir = new Date(year, month, 0).getDate();
  return { dari: `${year}-${mm}-01`, sampai: `${year}-${mm}-${akhir}` };
}

const rp = (n: Money) => "Rp " + Math.round(num(n)).toLocaleString("id-ID");

type Angka = { ditransfer: Money; komisi: Money; neto: Money };

export const LABEL_DI_KM = "Masih di KalyanaMitta";
export const LABEL_DITRANSFER = "Sudah ditransfer, belum dicocokkan";

/** "neto Rp 883.500, potongan KM Rp 46.500" */
export const netoPotongan = (r: Angka) => `neto ${rp(r.neto)}, potongan KM ${rp(r.komisi)}`;

/** Baris rincian di bawah saldo 1160; kosong bila saldonya nol. */
export function barisPiutangKm(r?: RincianPiutangKm): { label: string; nilai: number }[] {
  if (!r) return [];
  const baris: { label: string; nilai: number }[] = [];
  if (num(r.di_km) !== 0) baris.push({ label: LABEL_DI_KM, nilai: num(r.di_km) });
  if (num(r.ditransfer) !== 0) {
    baris.push({ label: `${LABEL_DITRANSFER} (${netoPotongan(r)})`, nilai: num(r.ditransfer) });
  }
  if (num(r.lainnya) !== 0) baris.push({ label: "Lainnya (jurnal manual)", nilai: num(r.lainnya) });
  return baris;
}

/**
 * Catatan untuk laporan yang memuat pendapatan/beban. null = tidak ada
 * transfer yang menunggu dicocokkan, jadi tidak perlu catatan.
 *
 * Sengaja tidak berbunyi "termasuk …": pada laporan per bulan, donasinya bisa
 * berasal dari bulan sebelumnya.
 */
export function catatanPendapatanKm(r?: Angka): string | null {
  if (!r || num(r.ditransfer) <= 0) return null;
  return (
    `Pendapatan dicatat sebelum potongan KalyanaMitta. Donasi ${rp(r.ditransfer)} sudah ditransfer ` +
    `KalyanaMitta tetapi belum dicocokkan dengan rekening koran: yang diterima di rekening ${rp(r.neto)}, ` +
    `potongan KM ${rp(r.komisi)} belum tercatat sebagai beban.`
  );
}

/** Catatan di bawah total penerimaan laporan cetak. */
export function catatanPenerimaanKm(r: Angka & { di_km: Money }): string[] {
  const c: string[] = [];
  if (num(r.ditransfer) > 0) {
    c.push(
      `Donasi KalyanaMitta ${rp(r.ditransfer)} sudah ditransfer tetapi belum dicocokkan dengan rekening koran. ` +
        `Setelah potongan KM ${rp(r.komisi)}, yang diterima di rekening ${rp(r.neto)}.`,
    );
  }
  if (num(r.di_km) > 0) {
    c.push(`Donasi ${rp(r.di_km)} masih di KalyanaMitta, belum ditransfer ke rekening.`);
  }
  return c;
}

export const CATATAN_FILTER_DANA =
  "Potongan KalyanaMitta (Komisi Platform) tidak termasuk dalam laporan ini karena filter kategori dana sedang dipakai.";
