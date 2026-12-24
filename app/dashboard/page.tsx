"use client";

import { SelectHTMLAttributes, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { DashboardDonasi } from "@/components/DashboardDonasi";
import { DashboardRingkasan } from "@/components/DashboardRingkasan";
import {
  DashboardDonasi as DataDonasi,
  DashboardSummary,
  getDashboardDonasi,
  getDashboardSummary,
  PeriodeDashboard,
} from "@/lib/dashboard";
import { NAMA_BULAN } from "@/lib/tanggal";
import { useAuth } from "@/lib/useAuth";
import { useVihara } from "@/lib/useVihara";

type Tab = "ringkasan" | "donasi";

/** Data selalu disimpan bersama periodenya, supaya judul grafik tidak mendahului angkanya. */
type Isi =
  | { tab: "ringkasan"; periode: PeriodeDashboard; data: DashboardSummary }
  | { tab: "donasi"; periode: PeriodeDashboard; data: DataDonasi };

const TABS: { key: Tab; label: string }[] = [
  { key: "ringkasan", label: "Ringkasan" },
  { key: "donasi", label: "Donasi" },
];

function Pilihan(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className="rounded-lg border border-km-border-strong bg-km-panel px-2 py-1.5 text-[12px] text-km-ink"
      {...props}
    />
  );
}

export default function DashboardPage() {
  const now = new Date();
  const { can } = useAuth();
  const { viharaId, ready } = useVihara();
  const [mode, setMode] = useState<"ytd" | "bulan">("ytd");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [pilihanTab, setPilihanTab] = useState<Tab | null>(null);
  const [isi, setIsi] = useState<Isi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tab boleh dibawa lewat URL (?tab=donasi).
  useEffect(() => {
    setPilihanTab(new URLSearchParams(window.location.search).get("tab") === "donasi" ? "donasi" : "ringkasan");
  }, []);

  // Tab Donasi memuat nama donatur: izinnya sama dengan Penerimaan Dana Umat.
  const bolehDonasi = ready && can("penerimaan.view");
  const tab: Tab | null = !ready || pilihanTab == null ? null : bolehDonasi ? pilihanTab : "ringkasan";

  const bukaTab = (t: Tab) => {
    setPilihanTab(t);
    window.history.replaceState(window.history.state, "", t === "donasi" ? "/dashboard?tab=donasi" : "/dashboard");
  };

  useEffect(() => {
    if (tab == null) return;
    let alive = true;
    const periode = { mode, year, month, vihara_id: viharaId };
    setLoading(true);
    setError(null);
    (tab === "donasi"
      ? getDashboardDonasi(periode).then((data): Isi => ({ tab, periode, data }))
      : getDashboardSummary(periode).then((data): Isi => ({ tab, periode, data }))
    )
      .then((x) => alive && setIsi(x))
      .catch((e) => {
        if (!alive) return;
        // Angka periode sebelumnya jangan tertinggal di bawah pesan gagal.
        setIsi(null);
        setError(e instanceof Error ? e.message : "Gagal memuat");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [tab, mode, year, month, viharaId]);

  const tampil = isi?.tab === tab ? isi : null;
  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];

  return (
    <AppShell title="Dashboard" subtitle="Ringkasan keuangan dan donasi organisasi">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {bolehDonasi ? (
          <div
            className="inline-flex rounded-lg border border-km-border-strong bg-km-bg p-0.5"
            role="tablist"
            aria-label="Tampilan dashboard"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                data-testid={`dashboard-tab-${t.key}`}
                onClick={() => bukaTab(t.key)}
                className={`rounded-md px-3 py-1.5 text-[12px] font-semibold transition ${
                  tab === t.key ? "bg-km-panel text-km-ink shadow-sm" : "text-km-ink-muted hover:text-km-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <Pilihan value={mode} onChange={(e) => setMode(e.target.value as "ytd" | "bulan")} aria-label="Mode periode">
            <option value="ytd">Setahun</option>
            <option value="bulan">Per bulan</option>
          </Pilihan>
          {mode === "bulan" && (
            <Pilihan value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Bulan">
              {NAMA_BULAN.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </Pilihan>
          )}
          <Pilihan value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Tahun">
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </Pilihan>
        </div>
      </div>

      {error && (
        <div className="mb-3 whitespace-pre-line rounded-lg border border-km-red bg-km-red-soft px-4 py-3 text-[12px] text-km-red-ink">
          {error}
        </div>
      )}

      {tampil ? (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={loading}>
          {tampil.tab === "donasi" ? (
            <DashboardDonasi data={tampil.data} periode={tampil.periode} />
          ) : (
            <DashboardRingkasan data={tampil.data} periode={tampil.periode} />
          )}
        </div>
      ) : (
        !error && <div className="py-16 text-center text-[12px] text-km-ink-muted">Memuat dashboard…</div>
      )}
    </AppShell>
  );
}
