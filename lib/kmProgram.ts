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
  amount: number;
  status: "paid" | "ditransfer" | "settled";
  status_label: string;
  date: string;
  penerimaan_id: number | null;
  penerimaan_code: string | null;
  vihara_code: string | null;
  vihara_name: string | null;
};

function qs(p: PeriodeParams): string {
  const sp = new URLSearchParams({ mode: p.mode, year: String(p.year) });
  if (p.mode === "bulan" && p.month) sp.set("month", String(p.month));
  if (p.vihara_id != null) sp.set("vihara_id", String(p.vihara_id));
  return sp.toString();
}

export function listKmPrograms(p: PeriodeParams) {
  return api<{ data: KmProgram[]; total: number; donation_count: number }>(`/api/km-programs?${qs(p)}`);
}

export async function listKmProgramDonations(id: number, p: PeriodeParams): Promise<KmProgramDonation[]> {
  const res = await api<{ data: KmProgramDonation[] }>(`/api/km-programs/${id}/donations?${qs(p)}`);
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
