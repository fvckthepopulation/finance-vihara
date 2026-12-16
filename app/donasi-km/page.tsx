"use client";

import { SelectHTMLAttributes, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Td, Th } from "@/components/Tabel";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DanaTag } from "@/components/DanaTag";
import { Field, Input, Select } from "@/components/Field";
import { Modal } from "@/components/Modal";
import { Toast } from "@/components/Toast";
import { fmtTanggal } from "@/lib/tanggal";
import { useAuth } from "@/lib/useAuth";
import { useVihara } from "@/lib/useVihara";
import {
  KmProgram,
  KmProgramDonation,
  listKmProgramDonations,
  listKmPrograms,
  mergeKmProgram,
  renameKmProgram,
} from "@/lib/kmProgram";

const fmtRp = (n: string | number) =>
  "Rp " + Math.round(typeof n === "string" ? Number(n) : n).toLocaleString("id-ID");

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const STATUS_TONE: Record<string, "warn" | "info" | "success"> = {
  paid: "warn",
  ditransfer: "info",
  settled: "success",
};

function TopbarSelect({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`rounded-lg border border-km-border-strong bg-km-panel px-2 py-1.5 text-[12px] text-km-ink ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

/**
 * Donasi KalyanaMitta per program. Nama program KM dikelompokkan otomatis
 * (tanggal/sesi dibuang), jadi "Puja Bakti Minggu 6" dan "Puja Bakti 13-12"
 * tampil sebagai satu program Puja Bakti.
 */
export default function DonasiKmPage() {
  const now = new Date();
  // Periode awal boleh dibawa dari dashboard (?mode=&year=&month=).
  const [mode, setMode] = useState<"ytd" | "bulan">("ytd");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [paramsRead, setParamsRead] = useState(false);
  const { viharaId, ready: viharaReady } = useVihara();
  const { can } = useAuth();
  const isOperator = can("km.map");

  const [rows, setRows] = useState<KmProgram[]>([]);
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ kind: "rename" | "merge"; program: KmProgram } | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("mode") === "bulan") setMode("bulan");
    const y = Number(sp.get("year"));
    if (y > 2000) setYear(y);
    const m = Number(sp.get("month"));
    if (m >= 1 && m <= 12) setMonth(m);
    setParamsRead(true);
  }, []);

  const periode = { mode, year, month, vihara_id: viharaId };

  useEffect(() => {
    if (!viharaReady || !paramsRead) return;
    let alive = true;
    setLoading(true);
    setError(null);
    listKmPrograms({ mode, year, month, vihara_id: viharaId })
      .then((r) => {
        if (!alive) return;
        setRows(r.data);
        setTotal(r.total);
        setCount(r.donation_count);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [mode, year, month, viharaId, viharaReady, paramsRead, reloadKey]);

  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];

  const periodSelector = (
    <div className="flex items-center gap-1.5">
      <TopbarSelect value={mode} onChange={(e) => setMode(e.target.value as "ytd" | "bulan")} aria-label="Mode periode">
        <option value="ytd">YTD</option>
        <option value="bulan">Per Bulan</option>
      </TopbarSelect>
      <TopbarSelect value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Tahun">
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </TopbarSelect>
      {mode === "bulan" && (
        <TopbarSelect value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Bulan">
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>{m}</option>
          ))}
        </TopbarSelect>
      )}
    </div>
  );

  return (
    <AppShell
      title="Donasi KalyanaMitta"
      subtitle="Donasi dari platform KalyanaMitta per program"
      actions={periodSelector}
    >
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
      {error && (
        <p className="mb-3 rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink">{error}</p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Total donasi" value={fmtRp(total)} tone="text-km-green" />
        <Stat label="Jumlah donasi" value={String(count)} />
        <Stat label="Program" value={String(rows.length)} />
        <Stat
          label="Sudah masuk rekening"
          value={fmtRp(rows.reduce((s, r) => s + r.total_settled, 0))}
        />
      </div>

      <Card className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-km-bg">
              <tr>
                <Th>Program</Th>
                <Th>Kategori Dana</Th>
                <Th className="text-right">Donasi</Th>
                <Th className="text-right">Di KalyanaMitta</Th>
                <Th className="text-right">Sudah ditransfer</Th>
                <Th className="text-right">Masuk rekening</Th>
                <Th className="text-right">Total</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-km-ink-muted">
                    Belum ada donasi KalyanaMitta pada periode ini.
                  </td>
                </tr>
              )}
              {rows.map((p) => (
                <ProgramRow
                  key={p.id}
                  p={p}
                  expanded={open === p.id}
                  onToggle={() => setOpen(open === p.id ? null : p.id)}
                  periode={periode}
                  onRename={isOperator && p.id !== 0 ? () => setEdit({ kind: "rename", program: p }) : undefined}
                  onMerge={isOperator && p.id !== 0 ? () => setEdit({ kind: "merge", program: p }) : undefined}
                />
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {edit && (
        <EditModal
          kind={edit.kind}
          program={edit.program}
          others={rows.filter((r) => r.id !== 0 && r.id !== edit.program.id)}
          onClose={() => setEdit(null)}
          onDone={(message) => {
            setEdit(null);
            setToast({ message, tone: "success" });
            setOpen(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </AppShell>
  );
}

function Stat({ label, value, tone = "text-km-ink" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-km-border bg-km-panel px-3 py-2.5">
      <p className="text-[11px] text-km-ink-muted">{label}</p>
      <p className={`text-[16px] font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function ProgramRow({
  p,
  expanded,
  onToggle,
  periode,
  onRename,
  onMerge,
}: {
  p: KmProgram;
  expanded: boolean;
  onToggle: () => void;
  periode: { mode: "ytd" | "bulan"; year: number; month: number; vihara_id: number | null };
  onRename?: () => void;
  onMerge?: () => void;
}) {
  const [items, setItems] = useState<KmProgramDonation[] | null>(null);

  useEffect(() => {
    if (!expanded) return;
    setItems(null);
    listKmProgramDonations(p.id, periode)
      .then(setItems)
      .catch(() => setItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, p.id, periode.mode, periode.year, periode.month, periode.vihara_id]);

  return (
    <>
      <tr className="cursor-pointer border-t border-km-border hover:bg-km-panel-soft" onClick={onToggle}>
        <Td className="font-medium">
          {p.name}
          {p.session_count > 1 && (
            <span className="ml-1 text-[11px] font-normal text-km-ink-muted">· {p.session_count} sesi</span>
          )}
        </Td>
        <Td>
          <div className="flex flex-wrap gap-1">
            {p.categories.map((c) => (
              <DanaTag key={c} category={c} />
            ))}
          </div>
        </Td>
        <Td className="text-right tabular-nums">{p.donation_count}</Td>
        <Td className="whitespace-nowrap text-right tabular-nums">{fmtRp(p.total_paid)}</Td>
        <Td className="whitespace-nowrap text-right tabular-nums">{fmtRp(p.total_ditransfer)}</Td>
        <Td className="whitespace-nowrap text-right tabular-nums">{fmtRp(p.total_settled)}</Td>
        <Td className="whitespace-nowrap text-right font-semibold tabular-nums text-km-green">{fmtRp(p.total)}</Td>
        <Td className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
          {onRename && (
            <Button variant="default" onClick={onRename}>Ganti nama</Button>
          )}{" "}
          {onMerge && (
            <Button variant="default" onClick={onMerge}>Gabungkan</Button>
          )}
        </Td>
      </tr>
      {expanded && (
        <tr className="border-t border-km-border bg-km-panel-soft">
          <td colSpan={8} className="px-3 py-2">
            {items === null ? (
              <p className="py-2 text-[11px] text-km-ink-muted">Memuat…</p>
            ) : items.length === 0 ? (
              <p className="py-2 text-[11px] text-km-ink-muted">Tidak ada donasi.</p>
            ) : (
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-left text-km-ink-muted">
                    <th className="py-1 pr-2">Tanggal</th>
                    <th className="py-1 pr-2">Sesi (nama di KalyanaMitta)</th>
                    <th className="py-1 pr-2">Organisasi</th>
                    <th className="py-1 pr-2">Donatur</th>
                    <th className="py-1 pr-2">Status</th>
                    <th className="py-1 pr-2">Penerimaan</th>
                    <th className="py-1 text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((d) => (
                    <tr key={d.id} className="border-t border-km-border">
                      <td className="py-1 pr-2 whitespace-nowrap">{fmtTanggal(d.date)}</td>
                      <td className="py-1 pr-2">{d.session ?? "—"}</td>
                      <td className="py-1 pr-2">{d.vihara_name ?? "—"}</td>
                      <td className="py-1 pr-2">{d.donor_name ?? "Anonim"}</td>
                      <td className="py-1 pr-2">
                        <Badge tone={STATUS_TONE[d.status] ?? "neutral"}>{d.status_label}</Badge>
                      </td>
                      <td className="py-1 pr-2 font-mono">{d.penerimaan_code ?? "—"}</td>
                      <td className="py-1 text-right tabular-nums">{fmtRp(d.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function EditModal({
  kind,
  program,
  others,
  onClose,
  onDone,
}: {
  kind: "rename" | "merge";
  program: KmProgram;
  others: KmProgram[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [name, setName] = useState(program.name);
  const [intoId, setIntoId] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (kind === "rename") {
        await renameKmProgram(program.id, name.trim());
        onDone(`Program diganti nama menjadi "${name.trim()}".`);
      } else {
        const res = await mergeKmProgram(program.id, intoId as number);
        const into = others.find((o) => o.id === intoId);
        onDone(`"${program.name}" digabung ke "${into?.name}" (${res.moved} donasi).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={kind === "rename" ? `Ganti nama "${program.name}"` : `Gabungkan "${program.name}"`}
      onClose={onClose}
      onSubmit={handleSubmit}
      width="max-w-md"
      footer={
        <>
          <Button type="button" variant="default" onClick={onClose}>Batal</Button>
          <Button
            type="submit"
            variant="primary"
            disabled={pending || (kind === "rename" ? !name.trim() : !intoId)}
          >
            {pending ? "Menyimpan…" : kind === "rename" ? "Simpan" : "Gabungkan"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {kind === "rename" ? (
          <Field label="Nama program">
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        ) : (
          <>
            <Field label="Gabungkan ke program">
              <Select required value={intoId ?? ""} onChange={(e) => setIntoId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">— pilih program —</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </Select>
            </Field>
            <p className="text-[11px] text-km-ink-muted">
              Berlaku untuk semua organisasi. Donasi berikutnya dengan penulisan yang sama otomatis masuk ke program
              tujuan.
            </p>
          </>
        )}
        {error && (
          <p className="rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink">{error}</p>
        )}
      </div>
    </Modal>
  );
}
