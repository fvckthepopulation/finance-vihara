import { api } from "./api";

/** Satu webhook KM yang ditahan karena organisasinya belum dipetakan. */
export type KmPendingEvent = {
  id: number;
  event_type: "donation.paid" | "settlement";
  ref: string;
  amount: string | null;
  status: "menunggu" | "gagal" | "diproses" | "ditolak";
  last_error: string | null;
  created_at: string;
};

export type KmPendingSuggestion = {
  id: number;
  code: string;
  name: string;
  entity: { id: number; code: string; legal_name: string } | null;
  score: number;
};

/** Organisasi KM (per ULID) yang event-nya masih menunggu pemetaan. */
export type KmPendingOrganisasi = {
  km_ulid: string;
  km_name: string | null;
  km_code: string | null;
  /** Sudah tertaut (mis. diisi manual) tapi event lamanya belum diproses. */
  linked_vihara: { id: number; code: string; name: string; entity_id: number | null } | null;
  donation_count: number;
  donation_total: number;
  settlement_count: number;
  failed_count: number;
  first_at: string;
  last_at: string;
  suggestions: KmPendingSuggestion[];
  events: KmPendingEvent[];
};

export type KmMapInput = { vihara_id: number } | { entity_id: number; name: string };

export type KmMapResult = {
  vihara: { id: number; code: string; name: string };
  processed: number;
  failed: number;
  events: { id: number; event_type: string; ref: string; status: string; last_error: string | null }[];
};

export async function listKmPending(): Promise<KmPendingOrganisasi[]> {
  const res = await api<{ data: KmPendingOrganisasi[] }>(`/api/km-pending`);
  return res.data;
}

export async function mapKmPending(ulid: string, input: KmMapInput): Promise<KmMapResult> {
  return api<KmMapResult>(`/api/km-pending/${ulid}/map`, { method: "POST", body: JSON.stringify(input) });
}

export async function rejectKmPending(ulid: string): Promise<{ rejected: number }> {
  return api<{ rejected: number }>(`/api/km-pending/${ulid}/reject`, { method: "POST" });
}

export async function rejectKmPendingEvent(id: number): Promise<{ rejected: number }> {
  return api<{ rejected: number }>(`/api/km-pending/events/${id}/reject`, { method: "POST" });
}
