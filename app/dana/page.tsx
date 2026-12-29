"use client";

import { fmtTanggal } from "@/lib/tanggal";
import { SelectHTMLAttributes, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Td, Th } from "@/components/Tabel";
import { Card, CardHeader } from "@/components/Card";
import { DanaTag } from "@/components/DanaTag";
import { KmProgramView } from "@/components/KmProgramView";
import { KmUnpaidView } from "@/components/KmUnpaidView";
import { DaftarTransferKm, InfoTransferKm, KotakTransferKategori } from "@/components/TransferKm";
import { DanaUmatCategory, DanaUmatResponse, getDanaUmat } from "@/lib/danaUmat";
import { KmDonationStatus, KmProgramList, listKmPrograms } from "@/lib/kmProgram";
import { batasPeriode, getKmTransfers, KmTransferResponse } from "@/lib/transferKm";
import { useVihara } from "@/lib/useVihara";

type View = "kategori" | "km";
type KmSub = "lunas" | "belum";
type Source = "" | "km" | "manual";

const VIEWS: { key: View; label: string }[] = [
  { key: "km", label: "KalyanaMitta" },
  { key: "kategori", label: "Semua donasi per kategori" },
];

const KM_SUBS: { key: KmSub; label: string }[] = [
  { key: "lunas", label: "Sudah dibayar" },
  { key: "belum", label: "Belum bayar" },
];

const fmtRp = (n: string | number) =>
  "Rp " + Math.round(typeof n === "string" ? Number(n) : n).toLocaleString("id-ID");

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

// Konfigurasi tab per mockup .dana-tabs-wrap (urutan sesuai API).
const TABS: { category: string; emoji: string; label: string; color: string }[] = [
  { category: "dana_perayaan", emoji: "🏮", label: "Dana Perayaan", color: "#B85C00" },
  { category: "dana_operasional", emoji: "☸", label: "Dana Operasional", color: "#1A4A7A" },
  { category: "dana_bhikkhu", emoji: "☸", label: "Dana Bhikkhu", color: "#5B3E8C" },
  { category: "dana_paramita", emoji: "🤲", label: "Dana Paramita", color: "#1A6B4A" },
];

function TopbarSelect({
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`rounded-lg border border-km-border-strong bg-km-panel px-2 py-1.5 text-[12px] text-km-ink ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export default function DanaPage() {
  const now = new Date();
  const [mode, setMode] = useState<"ytd" | "bulan">("ytd");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [activeTab, setActiveTab] = useState("dana_perayaan");
  const [source, setSource] = useState<Source>("");
  const [view, setView] = useState<View>("km");
  const [kmSub, setKmSub] = useState<KmSub>("lunas");
  const [statusAwal, setStatusAwal] = useState<KmDonationStatus | "">("");
  const [paramsRead, setParamsRead] = useState(false);
  const [data, setData] = useState<DanaUmatResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<KmTransferResponse | null>(null);
  const [transferLoading, setTransferLoading] = useState(true);
  const [transferError, setTransferError] = useState<string | null>(null);
  // Posisi uang KM untuk kategori yang dibuka; `kunci` mencegah angka kategori
  // atau periode sebelumnya tampil selama yang baru dimuat.
  const [kmKategori, setKmKategori] = useState<{ kunci: string; status: KmProgramList["by_status"] } | null>(null);
  const { viharaId, ready: viharaReady } = useVihara();
  const kunciKm = [activeTab, mode, year, mode === "bulan" ? month : "", viharaId ?? ""].join("|");

  // Tampilan & periode boleh dibawa lewat URL (?tampilan=kategori[&sumber=] atau ?km=belum,
  // &status=, &mode=&year=&month=), mis. dari kartu dashboard atau alamat lama /donasi-km.
  // Tanpa ?tampilan= yang terbuka adalah KalyanaMitta.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("tampilan") === "kategori") setView("kategori");
    if (sp.get("km") === "belum") setKmSub("belum");
    // Alamat lama ?tampilan=belum (tab terpisah sebelum digabung).
    if (sp.get("tampilan") === "belum") {
      setView("km");
      setKmSub("belum");
    }
    const st = sp.get("status");
    if (st === "paid" || st === "ditransfer" || st === "settled") setStatusAwal(st);
    const s = sp.get("sumber");
    if (s === "km" || s === "manual") {
      setSource(s);
      // Tautan lama tab kategori hanya membawa ?sumber=, tanpa ?tampilan=.
      if (!sp.has("tampilan")) setView("kategori");
    }
    if (sp.get("mode") === "bulan") setMode("bulan");
    const y = Number(sp.get("year"));
    if (y > 2000) setYear(y);
    const m = Number(sp.get("month"));
    if (m >= 1 && m <= 12) setMonth(m);
    setParamsRead(true);
  }, []);

  // Simpan pilihan di URL supaya tautannya bisa dibagikan.
  useEffect(() => {
    if (!paramsRead) return;
    const sp = new URLSearchParams();
    if (view === "kategori") sp.set("tampilan", "kategori");
    if (view === "km" && kmSub === "belum") sp.set("km", "belum");
    if (view === "kategori" && source) sp.set("sumber", source);
    if (mode === "bulan") {
      sp.set("mode", "bulan");
      sp.set("month", String(month));
    }
    if (year !== now.getFullYear()) sp.set("year", String(year));
    const qs = sp.toString();
    window.history.replaceState(window.history.state, "", qs ? `/dana?${qs}` : "/dana");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsRead, view, kmSub, source, mode, year, month]);

  useEffect(() => {
    if (!viharaReady || !paramsRead || view !== "kategori") return;
    let alive = true;
    setLoading(true);
    setError(null);
    getDanaUmat({ mode, year, month, vihara_id: viharaId, source: source || null })
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Gagal memuat");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [mode, year, month, viharaId, viharaReady, source, paramsRead, view]);

  // Transfer KM dipakai kedua tampilan: baris info (kategori) & daftar (KM).
  useEffect(() => {
    if (!viharaReady || !paramsRead) return;
    let alive = true;
    setTransferLoading(true);
    setTransferError(null);
    getKmTransfers({ ...batasPeriode(mode, year, month), vihara_id: viharaId })
      .then((d) => {
        if (alive) setTransfer(d);
      })
      .catch((e) => {
        if (!alive) return;
        setTransfer(null);
        setTransferError(e instanceof Error ? e.message : "Gagal memuat transfer KalyanaMitta");
      })
      .finally(() => {
        if (alive) setTransferLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [mode, year, month, viharaId, viharaReady, paramsRead]);

  useEffect(() => {
    if (!viharaReady || !paramsRead || view !== "kategori" || source === "manual") return;
    let alive = true;
    listKmPrograms({ mode, year, month, vihara_id: viharaId }, { kategori: activeTab })
      .then((r) => {
        if (alive) setKmKategori({ kunci: kunciKm, status: r.by_status });
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Gagal memuat transfer KalyanaMitta");
      });
    return () => {
      alive = false;
    };
    // kunciKm memuat activeTab, periode, dan organisasi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciKm, viharaReady, paramsRead, view, source]);

  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];

  const periodSelector = (
    <div className="flex items-center gap-1.5">
      {view === "kategori" && (
        <TopbarSelect
          value={source}
          onChange={(e) => setSource(e.target.value as Source)}
          className="max-w-[140px]"
          aria-label="Sumber"
          data-testid="dana-sumber"
        >
          <option value="">Semua sumber</option>
          <option value="km">KalyanaMitta</option>
          <option value="manual">Input manual</option>
        </TopbarSelect>
      )}
      <TopbarSelect
        value={mode}
        onChange={(e) => setMode(e.target.value as "ytd" | "bulan")}
        className="max-w-[110px]"
        aria-label="Mode periode"
      >
        <option value="ytd">YTD</option>
        <option value="bulan">Per Bulan</option>
      </TopbarSelect>
      <TopbarSelect
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
        className="max-w-[90px]"
        aria-label="Tahun"
      >
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </TopbarSelect>
      {mode === "bulan" && (
        <TopbarSelect
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="max-w-[105px]"
          aria-label="Bulan"
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>{m}</option>
          ))}
        </TopbarSelect>
      )}
    </div>
  );

  const byCategory = new Map<string, DanaUmatCategory>(
    (data?.categories ?? []).map((c) => [c.category, c]),
  );
  const activeConfig = TABS.find((t) => t.category === activeTab) ?? TABS[0];
  const active = byCategory.get(activeConfig.category);

  return (
    <AppShell
      title="Penerimaan Dana Umat"
      subtitle={
        view === "km"
          ? kmSub === "belum"
            ? "Donasi KalyanaMitta yang belum dibayar (hanya informasi)"
            : "Donasi dari platform KalyanaMitta per program"
          : "Donasi KalyanaMitta dan donasi langsung, per kategori dana"
      }
      actions={periodSelector}
    >
      {/* Pilihan tampilan: donasi KalyanaMitta / semua donasi per kategori */}
      <div
        className="mb-3 inline-flex rounded-lg border border-km-border-strong bg-km-bg p-0.5"
        role="tablist"
        aria-label="Tampilan"
        data-testid="dana-tampilan"
      >
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={view === v.key}
            onClick={() => {
              // Membuka tab KalyanaMitta selalu mulai dari "Sudah dibayar".
              if (v.key === "km" && view !== "km") {
                setKmSub("lunas");
                setStatusAwal("");
              }
              setView(v.key);
            }}
            className={`rounded-md px-3 py-1.5 text-[12px] font-semibold transition ${
              view === v.key
                ? "bg-km-panel text-km-ink shadow-sm"
                : "text-km-ink-muted hover:text-km-ink"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* Sub-tab KalyanaMitta: baris sendiri di bawah tab utama. */}
      {view === "km" && (
        <div
          className="mb-4 flex gap-5 border-b border-km-border"
          role="tablist"
          aria-label="Status donasi KalyanaMitta"
          data-testid="dana-km-sub"
        >
          {KM_SUBS.map((k) => (
            <button
              key={k.key}
              type="button"
              role="tab"
              aria-selected={kmSub === k.key}
              onClick={() => setKmSub(k.key)}
              className={`-mb-px border-b-2 px-0.5 pb-2 text-[12px] font-semibold transition ${
                kmSub === k.key
                  ? "border-km-ink text-km-ink"
                  : "border-transparent text-km-ink-muted hover:text-km-ink"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}

      {view === "km" && kmSub === "lunas" ? (
        <>
          <DaftarTransferKm data={transfer} loading={transferLoading} error={transferError} />
          {/* key: pilihan status dari URL baru terbaca setelah halaman terpasang. */}
          <KmProgramView
            key={statusAwal}
            statusAwal={statusAwal}
            periode={{ mode, year, month, vihara_id: viharaId }}
            ready={viharaReady && paramsRead}
          />
        </>
      ) : view === "km" ? (
        <KmUnpaidView
          periode={{ mode, year, month, vihara_id: viharaId }}
          ready={viharaReady && paramsRead}
        />
      ) : (
        <>
          {error && (
            <p className="mb-3 rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink whitespace-pre-line">
              {error}
            </p>
          )}

          {source !== "manual" && (
            <InfoTransferKm
              data={transfer}
              onBuka={() => {
                setKmSub("lunas");
                setView("km");
              }}
            />
          )}

          <Card className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <CardHeader
              title="Penerimaan Dana Umat"
              subtitle="Donasi KalyanaMitta dan donasi langsung, per kategori dana"
            />

            {/* Pill tab bar — 4 tab sama lebar (mockup .dana-tabs-wrap) */}
            <div className="grid grid-cols-2 border-b-2 border-km-border sm:grid-cols-4">
              {TABS.map((t) => {
                const cat = byCategory.get(t.category);
                const isActive = t.category === activeTab;
                return (
                  <button
                    key={t.category}
                    type="button"
                    onClick={() => setActiveTab(t.category)}
                    className={`-mb-0.5 px-3 py-3.5 text-center text-[12px] font-semibold transition ${
                      isActive
                        ? "bg-km-panel"
                        : "bg-km-bg text-km-ink-muted hover:bg-km-panel hover:text-km-ink"
                    }`}
                    style={
                      isActive
                        ? { color: t.color, borderBottom: `3px solid ${t.color}` }
                        : { borderBottom: "3px solid transparent" }
                    }
                  >
                    <span className="block">
                      {t.emoji} {t.label}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-medium opacity-70">
                      {cat ? `${cat.count} transaksi | ${fmtRp(cat.total)}` : "— transaksi"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Stats row */}
            <div className="flex flex-wrap gap-3 border-b border-km-border px-4 py-3">
              <div className="min-w-[120px] flex-1">
                <div className="text-[11px] text-km-ink-muted">Total Penerimaan</div>
                <div className="text-[18px] font-medium tabular-nums text-km-green">
                  {fmtRp(active?.total ?? 0)}
                </div>
                {active?.programs.some((p) => p.km_count > 0) && (
                  <div className="text-[10.5px] text-km-ink-muted">donasi umat, sebelum potongan KM</div>
                )}
              </div>
              {source !== "manual" && kmKategori?.kunci === kunciKm && (
                <KotakTransferKategori status={kmKategori.status} />
              )}
              <div className="min-w-[120px] flex-1">
                <div className="text-[11px] text-km-ink-muted">Jumlah Transaksi</div>
                <div className="text-[18px] font-medium tabular-nums text-km-ink">
                  {active?.count ?? 0}
                </div>
              </div>
            </div>

            {/* Ringkasan per program (atas seluruh penerimaan kategori ini) */}
            {active && active.programs.length > 0 && (
              <div className="border-b border-km-border px-4 py-3">
                <div className="mb-1.5 text-[11px] font-semibold text-km-ink-muted">Per program</div>
                <div className="flex flex-wrap gap-2" data-testid="dana-per-program">
                  {active.programs.map((p) => (
                    <div key={p.label} className="rounded-lg border border-km-border bg-km-panel-soft px-2.5 py-1.5">
                      <div className="text-[12px] font-medium text-km-ink">
                        {p.label}
                        {p.km_count > 0 && <KmMark />}
                      </div>
                      <div className="text-[11px] tabular-nums text-km-ink-muted">
                        {p.count} transaksi · {fmtRp(p.total)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tabel per tab */}
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="bg-km-bg">
                  <tr>
                    <Th>Tanggal</Th>
                    <Th>Program</Th>
                    <Th>Donatur / Sumber</Th>
                    <Th>Diterima oleh</Th>
                    <Th>Kategori Dana</Th>
                    <Th>Catatan</Th>
                    <Th className="whitespace-nowrap text-right">Jumlah</Th>
                  </tr>
                </thead>
                <tbody>
                  {loading && !data ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-10 text-center text-km-ink-muted">
                        Memuat…
                      </td>
                    </tr>
                  ) : !active || active.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-10 text-center text-km-ink-muted">
                        Belum ada penerimaan {activeConfig.label}
                      </td>
                    </tr>
                  ) : (
                    active.rows.map((r) => (
                      <tr key={r.id} className="border-t border-km-border hover:bg-km-panel-soft">
                        <Td className="whitespace-nowrap">{fmtTanggal(r.date)}</Td>
                        <Td>
                          <span title={r.program_session ?? undefined}>{r.program ?? "—"}</span>
                          {r.source === "km" && <KmMark />}
                          {r.program_session && r.program_session !== r.program && (
                            <div className="text-[10px] text-km-ink-muted">{r.program_session}</div>
                          )}
                        </Td>
                        <Td>
                          {r.donor || r.name}
                          {r.donor_phone && (
                            <div className="whitespace-nowrap text-[11px] text-km-ink-muted" data-testid="donor-phone">
                              {r.donor_phone}
                            </div>
                          )}
                        </Td>
                        <Td>{r.received_by ?? "—"}</Td>
                        <Td>
                          <DanaTag category={activeConfig.category} />
                        </Td>
                        <Td className="max-w-[220px] truncate text-km-ink-muted">
                          {r.description ?? "—"}
                        </Td>
                        <Td className="whitespace-nowrap text-right tabular-nums font-medium text-km-green">
                          {fmtRp(r.amount)}
                        </Td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </AppShell>
  );
}

/** Penanda kecil: berasal dari KalyanaMitta. */
function KmMark() {
  return (
    <span
      className="ml-1 rounded bg-km-amber-soft px-1 py-px align-middle text-[9px] font-semibold text-km-amber-ink"
      title="Donasi lewat KalyanaMitta"
    >
      KM
    </span>
  );
}
