"use client";

import { useEffect, useState } from "react";
import { Td, Th } from "@/components/Tabel";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, Input, Select } from "@/components/Field";
import { fmtTanggal } from "@/lib/tanggal";
import {
  KmBelumBayarResponse,
  KmBelumBayarStatus,
  getKmBelumBayar,
} from "@/lib/kmBelumBayar";
import type { KmPeriode } from "@/components/KmProgramView";

const fmtRp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");

const STATUS: Record<KmBelumBayarStatus, { label: string; tone: "info" | "warn" | "danger" }> = {
  unpaid: { label: "Belum dibayar", tone: "info" },
  expired: { label: "Kedaluwarsa", tone: "warn" },
  cancelled: { label: "Dibatalkan", tone: "danger" },
};

const FILTER_AWAL = { status: "" as KmBelumBayarStatus | "", program: "", cari: "" };

/**
 * Donasi KalyanaMitta untuk vihara ini yang BELUM lunas (tampilan "Belum
 * dibayar" di Penerimaan Dana Umat). Dibaca langsung dari KalyanaMitta saat
 * dibuka; hanya informasi — belum menjadi penerimaan, tidak masuk laporan.
 */
export function KmUnpaidView({ periode, ready }: { periode: KmPeriode; ready: boolean }) {
  const { mode, year, month, vihara_id: viharaId } = periode;
  const [f, setF] = useState({ ...FILTER_AWAL });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<KmBelumBayarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Pencarian dikirim setelah berhenti mengetik sebentar.
  useEffect(() => {
    const t = setTimeout(() => setQ(f.cari.trim()), 400);
    return () => clearTimeout(t);
  }, [f.cari]);

  // Filter/periode berubah → kembali ke halaman 1.
  useEffect(() => {
    setPage(1);
  }, [mode, year, month, viharaId, f.status, f.program, q]);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoading(true);
    setError(null);
    getKmBelumBayar({ mode, year, month, vihara_id: viharaId, status: f.status, program: f.program, q, page })
      .then((r) => alive && setRes(r))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [mode, year, month, viharaId, f.status, f.program, q, page, ready]);

  const rows = res?.data ?? [];
  const meta = res?.meta;
  const by = res?.summary.by_status ?? {};
  const multiVihara = new Set(rows.map((r) => r.org_ulid)).size > 1 || viharaId == null;

  return (
    <div data-testid="dana-view-belum-bayar">
      <p className="mb-3 rounded-lg border border-km-border bg-km-panel-soft px-3 py-2 text-[12px] text-km-ink-soft">
        Hanya informasi: donasi di KalyanaMitta yang belum lunas. Belum menjadi penerimaan dan
        tidak masuk jurnal maupun laporan. Data dibaca langsung dari KalyanaMitta.
      </p>
      {error && (
        <p className="mb-3 rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink">{error}</p>
      )}
      {res && !res.linked && (
        <p className="mb-3 rounded-lg border border-km-border bg-km-panel-soft px-3 py-2 text-[12px] text-km-ink-muted">
          Vihara ini belum tertaut ke KalyanaMitta.
        </p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Total belum lunas" value={fmtRp(res?.summary.total_amount ?? 0)} sub={`${res?.summary.count ?? 0} donasi`} />
        <Stat label="Belum dibayar" value={fmtRp(by.unpaid?.amount ?? 0)} sub={`${by.unpaid?.count ?? 0} donasi`} tone="text-km-blue-ink" />
        <Stat label="Kedaluwarsa" value={fmtRp(by.expired?.amount ?? 0)} sub={`${by.expired?.count ?? 0} donasi`} tone="text-km-amber-ink" />
        <Stat label="Dibatalkan" value={fmtRp(by.cancelled?.amount ?? 0)} sub={`${by.cancelled?.count ?? 0} donasi`} tone="text-km-red-ink" />
      </div>

      <Card className="mb-3.5">
        <div className="grid grid-cols-1 gap-2.5 px-4 py-3.5 sm:grid-cols-3">
          <Field label="Cari">
            <Input
              data-testid="belum-bayar-cari"
              placeholder="No. pesanan, nama donatur, program…"
              value={f.cari}
              onChange={(e) => setF({ ...f, cari: e.target.value })}
            />
          </Field>
          <Field label="Status">
            <Select
              data-testid="belum-bayar-status"
              value={f.status}
              onChange={(e) => setF({ ...f, status: e.target.value as KmBelumBayarStatus | "" })}
            >
              <option value="">Semua status</option>
              {(Object.keys(STATUS) as KmBelumBayarStatus[]).map((k) => (
                <option key={k} value={k}>{STATUS[k].label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Program">
            <Select
              data-testid="belum-bayar-program"
              value={f.program}
              onChange={(e) => setF({ ...f, program: e.target.value })}
            >
              <option value="">Semua program</option>
              {(res?.programs ?? []).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex items-center justify-end border-t border-km-border bg-km-panel-soft px-4 py-2.5">
          <Button size="sm" variant="default" data-testid="belum-bayar-reset" onClick={() => setF({ ...FILTER_AWAL })}>
            Reset filter
          </Button>
        </div>
      </Card>

      <Card className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-km-bg">
              <tr>
                <Th>Tanggal</Th>
                <Th>No. Pesanan</Th>
                <Th>Donatur</Th>
                <Th>Program</Th>
                {multiVihara && <Th>Vihara</Th>}
                <Th>Status</Th>
                <Th className="text-right">Nominal</Th>
              </tr>
            </thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={multiVihara ? 7 : 6} className="px-3 py-10 text-center text-km-ink-muted">
                    Tidak ada donasi belum lunas pada periode & filter ini.
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={`${r.order_number}-${r.program}-${r.org_ulid}`} className="border-t border-km-border hover:bg-km-panel-soft">
                  <Td className="whitespace-nowrap">{r.ordered_at ? fmtTanggal(r.ordered_at) : "—"}</Td>
                  <Td className="whitespace-nowrap font-mono text-[11px]">{r.order_number}</Td>
                  <Td>{r.donor_name || "—"}</Td>
                  <Td>{r.program || "—"}</Td>
                  {multiVihara && <Td>{r.vihara_name ?? "—"}</Td>}
                  <Td>
                    <Badge tone={STATUS[r.status]?.tone ?? "neutral"}>{STATUS[r.status]?.label ?? r.status}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-right font-medium tabular-nums">{fmtRp(r.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-km-border px-4 py-2.5 text-[12px] text-km-ink-muted">
            <span>
              Halaman {meta.page} dari {meta.last_page} · {meta.total} donasi
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="default" disabled={meta.page <= 1} onClick={() => setPage(meta.page - 1)}>
                Sebelumnya
              </Button>
              <Button size="sm" variant="default" disabled={meta.page >= meta.last_page} onClick={() => setPage(meta.page + 1)}>
                Berikutnya
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, sub, tone = "text-km-ink" }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-km-border bg-km-panel px-3 py-2.5">
      <p className="text-[11px] text-km-ink-muted">{label}</p>
      <p className={`text-[16px] font-semibold tabular-nums ${tone}`}>{value}</p>
      {sub && <p className="text-[11px] text-km-ink-muted">{sub}</p>}
    </div>
  );
}
