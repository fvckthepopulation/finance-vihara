import { api } from "./api";

/** Periode sama dengan dashboard & Dana Umat. */
export type PeriodeParams = {
  mode: "ytd" | "bulan";
  year: number;
  month?: number;
  vihara_id?: number | null;
};

/** Ringkasan satu kelompok program donasi KalyanaMitta. id 0 = tanpa nama program. */
export type KmProgram = {
  id: number;
  name: string;
  donation_count: number;
  session_count: number;
  total: number;
  categories: string[];
  total_paid: number;
  total_ditransfer: number;
  total_settled: number;
  last_date: string | null;
};

export type KmProgramDonation = {
  id: number;
  ref: string;
  session: string | null;
  category: string;
  donor_name: string | null;
  donor_phone?: string | null;
  amount: number;
  status: "paid" | "ditransfer" | "settled";
  status_label: string;
  date: string;
  penerimaan_id: number | null;
  penerimaan_code: string | null;
  vihara_code: string | null;
  vihara_name: string | null;
};

export type KmDonationStatus = KmProgramDonation["status"];

/** Filter tab Sudah dibayar: cari (no. pesanan, donatur, telepon, program), kategori, status. */
export type KmProgramFilter = { cari?: string; kategori?: string; status?: KmDonationStatus | "" };

export type KmProgramList = {
  data: KmProgram[];
  total: number;
  donation_count: number;
  /** Per posisi uang; ikut cari & kategori, tidak ikut filter status. */
  by_status?: Record<KmDonationStatus, KmStatusRingkas>;
};

/** amount = donasi sebelum potongan; neto null = tidak bisa dipastikan (satu transfer tampil sebagian, atau ada donasi yang potongannya belum diketahui). */
export type KmStatusRingkas = { count: number; amount: number; komisi?: number | null; neto?: number | null };

function qs(p: PeriodeParams, f: KmProgramFilter = {}): string {
  const sp = new URLSearchParams({ mode: p.mode, year: String(p.year) });
  if (p.mode === "bulan" && p.month) sp.set("month", String(p.month));
  if (p.vihara_id != null) sp.set("vihara_id", String(p.vihara_id));
  if (f.cari) sp.set("cari", f.cari);
  if (f.kategori) sp.set("kategori", f.kategori);
  if (f.status) sp.set("status", f.status);
  return sp.toString();
}

export function listKmPrograms(p: PeriodeParams, f: KmProgramFilter = {}) {
  return api<KmProgramList>(`/api/km-programs?${qs(p, f)}`);
}

export async function listKmProgramDonations(
  id: number,
  p: PeriodeParams,
  f: KmProgramFilter = {},
): Promise<KmProgramDonation[]> {
  const res = await api<{ data: KmProgramDonation[] }>(`/api/km-programs/${id}/donations?${qs(p, f)}`);
  return res.data;
}

export function renameKmProgram(id: number, name: string) {
  return api<{ id: number; name: string }>(`/api/km-programs/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function mergeKmProgram(id: number, intoId: number) {
  return api<{ moved: number }>(`/api/km-programs/${id}/merge`, {
    method: "POST",
    body: JSON.stringify({ into_id: intoId }),
  });
}

/** Kategori dana program di satu organisasi; null = ikut kategori dari KalyanaMitta. */
export type KategoriOrganisasi = {
  vihara_id: number;
  code: string;
  name: string;
  kategori: string | null;
  donasi: {
    category: string;
    kategori_km: string | null;
    count: number;
    total: number;
    /** Bagian yang ada di periode tutup buku, jadi tidak bisa dipindahkan. */
    terkunci: number;
    total_terkunci: number;
  }[];
};

export type RiwayatKategori = {
  id: number;
  vihara_id: number;
  vihara_name: string | null;
  kategori: string | null;
  dipindahkan: number;
  total: number;
  oleh: string | null;
  pada: string;
};

export function getKategoriProgram(id: number) {
  return api<{ organisasi: KategoriOrganisasi[]; riwayat: RiwayatKategori[] }>(`/api/km-programs/${id}/kategori`);
}

export function aturKategoriProgram(id: number, body: { vihara_id: number; kategori: string | null; pindahkan: boolean }) {
  return api<{
    dipindahkan: number;
    total: number;
    jurnal: number;
    terkunci: number;
    /** Pengeluaran lama yang kini dibiayai dana ini, dan nilainya. */
    biaya: number;
    dilepas: number;
    /** Pengeluaran di periode tutup buku yang tidak ikut dihitung. */
    biaya_terkunci: number;
  }>(`/api/km-programs/${id}/kategori`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}
