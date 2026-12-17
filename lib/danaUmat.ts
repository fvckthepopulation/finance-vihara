import { api } from "./api";

// Penerimaan Dana Umat — rincian penerimaan per kategori dana (/api/dana-umat).
// API selalu mengembalikan 4 kategori dengan urutan:
// dana_perayaan, dana_operasional, dana_bhikkhu, dana_paramita.

export type DanaUmatRow = {
  id: number;
  date: string;
  name: string;
  donor: string | null;
  /** No. telepon donatur (KalyanaMitta atau isian form), bisa kosong. */
  donor_phone?: string | null;
  received_by: string | null;
  method: string;
  source: "km" | "manual";
  description: string | null;
  amount: number | string;
  /** Kelompok program KM (KalyanaMitta) atau Nama Penerimaan (manual). */
  program: string | null;
  /** Nama asli dari KalyanaMitta, mis. "Puja Bakti Minggu 6". */
  program_session: string | null;
};

export type DanaUmatProgram = {
  label: string;
  count: number;
  km_count: number;
  total: number | string;
};

export type DanaUmatCategory = {
  category: string;
  label: string;
  count: number;
  total: number | string;
  programs: DanaUmatProgram[];
  rows: DanaUmatRow[];
};

export type DanaUmatResponse = {
  period: { mode: "ytd" | "bulan"; year: number; month: number | null };
  categories: DanaUmatCategory[];
};

export function getDanaUmat(params: {
  mode: "ytd" | "bulan";
  year: number;
  month?: number;
  vihara_id?: number | null;
  source?: "km" | "manual" | null;
}): Promise<DanaUmatResponse> {
  const sp = new URLSearchParams({ mode: params.mode, year: String(params.year) });
  if (params.mode === "bulan" && params.month) sp.set("month", String(params.month));
  if (params.vihara_id != null) sp.set("vihara_id", String(params.vihara_id));
  if (params.source) sp.set("source", params.source);
  return api<DanaUmatResponse>(`/api/dana-umat?${sp}`);
}
