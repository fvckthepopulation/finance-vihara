import { api } from "@/lib/api";

export type KmBelumBayarStatus = "unpaid" | "expired" | "cancelled";

export type KmBelumBayarRow = {
  order_number: string;
  ordered_at: string | null;
  donor_name: string;
  program: string;
  amount: number;
  status: KmBelumBayarStatus;
  org_ulid: string;
  vihara_name: string | null;
};

export type KmBelumBayarResponse = {
  linked: boolean;
  data: KmBelumBayarRow[];
  summary: {
    count: number;
    total_amount: number;
    by_status: Partial<Record<KmBelumBayarStatus, { count: number; amount: number }>>;
  };
  programs: string[];
  meta: { page: number; per_page: number; total: number; last_page: number };
};

/** Donasi KalyanaMitta yang belum dibayar — dibaca langsung dari KM, hanya informasi. */
export function getKmBelumBayar(params: {
  mode: "ytd" | "bulan";
  year: number;
  month?: number;
  vihara_id?: number | null;
  status?: KmBelumBayarStatus | "";
  program?: string;
  q?: string;
  page?: number;
}): Promise<KmBelumBayarResponse> {
  const sp = new URLSearchParams({ mode: params.mode, year: String(params.year) });
  if (params.mode === "bulan" && params.month) sp.set("month", String(params.month));
  if (params.vihara_id != null) sp.set("vihara_id", String(params.vihara_id));
  if (params.status) sp.set("status", params.status);
  if (params.program) sp.set("program", params.program);
  if (params.q) sp.set("q", params.q);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  return api<KmBelumBayarResponse>(`/api/km/donasi-belum-dibayar?${sp}`);
}
