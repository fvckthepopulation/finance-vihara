"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Modal } from "@/components/Modal";
import { Field, Input, Select } from "@/components/Field";
import { dialog } from "@/components/Dialog";
import { formatIDR } from "@/lib/shared";
import {
  KmPendingEvent,
  KmPendingOrganisasi,
  listKmPending,
  mapKmPending,
  rejectKmPending,
  rejectKmPendingEvent,
} from "@/lib/kmPending";
import { listEntities, MasterEntity } from "@/lib/masters";
import { listAllViharas, Vihara } from "@/lib/vihara";

/**
 * Event KalyanaMitta yang tertahan: organisasinya belum dipetakan, atau
 * datanya perlu dibereskan dulu (mis. rekening tujuan settlement tidak
 * terdaftar di Master Rekening). Satu environment bisa berisi beberapa
 * yayasan dan data KM tidak menyebut yayasan, jadi admin yang menentukan
 * organisasi & yayasannya.
 */
export function KmPendingPanel({
  isGlobal,
  onMapped,
  onToast,
}: {
  isGlobal: boolean;
  onMapped: () => void;
  onToast: (message: string, tone: "success" | "error") => void;
}) {
  const [rows, setRows] = useState<KmPendingOrganisasi[]>([]);
  const [mapping, setMapping] = useState<KmPendingOrganisasi | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  function reload() {
    listKmPending()
      .then((r) => {
        setRows(r);
        setLoadError(null);
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Gagal memuat"));
  }

  useEffect(reload, []);

  async function handleReject(o: KmPendingOrganisasi) {
    const ya = await dialog.confirm({
      title: `Tolak organisasi KM "${o.km_name ?? o.km_ulid}"`,
      message:
        "Gunakan hanya bila organisasi ini bukan milik environment ini. Donasinya tidak akan dicatat di sini.",
      confirmLabel: "Tolak",
      tone: "danger",
      action: () => rejectKmPending(o.km_ulid),
    });
    if (ya) reload();
  }

  async function handleRejectEvent(e: KmPendingEvent) {
    const ya = await dialog.confirm({
      title: `Tolak event ${e.ref}`,
      message:
        "Event ini saja yang tidak dicatat. Event lain organisasi ini tetap diproses. Settlement yang memuat donasi ini akan ikut gagal.",
      confirmLabel: "Tolak event",
      tone: "danger",
      action: () => rejectKmPendingEvent(e.id),
    });
    if (ya) reload();
  }

  if (loadError) {
    return (
      <p className="mb-4 rounded-lg border border-km-amber bg-km-amber-soft px-3 py-2 text-[12px] text-km-amber-ink">
        Daftar organisasi KalyanaMitta yang belum dipetakan gagal dimuat ({loadError}). Donasi KM yang tertahan mungkin
        tidak terlihat —{" "}
        <button type="button" className="underline" onClick={reload}>
          coba lagi
        </button>
        .
      </p>
    );
  }

  if (rows.length === 0) return null;

  return (
    <>
      <Card className="mb-4 border-km-amber">
        <div className="border-b border-km-border bg-km-amber-soft px-4 py-2.5">
          <p className="text-[13px] font-semibold text-km-amber-ink">
            Event KalyanaMitta tertahan ({rows.length})
          </p>
          <p className="text-[11px] text-km-amber-ink">
            Donasi atau settlement dari Finance KM sudah diterima tapi belum dicatat: organisasinya belum dipetakan, atau
            datanya perlu dibereskan (mis. rekening tujuan tidak terdaftar). Bereskan penyebabnya, lalu petakan atau
            proses ulang.
          </p>
        </div>
        <table className="w-full text-[12px]">
          <tbody>
            {rows.map((o) => (
              <PendingRow
                key={o.km_ulid}
                o={o}
                expanded={open === o.km_ulid}
                onToggle={() => setOpen(open === o.km_ulid ? null : o.km_ulid)}
                onMap={() => setMapping(o)}
                onReject={isGlobal ? () => handleReject(o) : undefined}
                onRejectEvent={isGlobal ? handleRejectEvent : undefined}
              />
            ))}
          </tbody>
        </table>
      </Card>

      {mapping && (
        <MapModal
          o={mapping}
          onClose={() => setMapping(null)}
          onDone={(message, tone) => {
            setMapping(null);
            onToast(message, tone);
            reload();
            onMapped();
          }}
        />
      )}
    </>
  );
}

function PendingRow({
  o,
  expanded,
  onToggle,
  onMap,
  onReject,
  onRejectEvent,
}: {
  o: KmPendingOrganisasi;
  expanded: boolean;
  onToggle: () => void;
  onMap: () => void;
  onReject?: () => void;
  onRejectEvent?: (e: KmPendingEvent) => void;
}) {
  return (
    <>
      <tr className="border-t border-km-border">
        <td className="px-3 py-2">
          <p className="font-medium text-km-ink">{o.km_name ?? "(tanpa nama)"}</p>
          <p className="font-mono text-[11px] text-km-ink-muted">
            KM {o.km_ulid}
            {o.km_code ? ` · kode KM ${o.km_code}` : ""}
          </p>
          {o.linked_vihara && (
            <p className="text-[11px] text-km-ink-soft">
              Sudah tertaut ke {o.linked_vihara.code} — {o.linked_vihara.name}; event tertahan belum diproses.
            </p>
          )}
          {alasanGagal(o).map((alasan) => (
            <p key={alasan} className="text-[11px] text-km-red-ink" data-testid="km-pending-alasan">
              {alasan}
            </p>
          ))}
        </td>
        <td className="px-3 py-2 text-right">
          {o.donation_count > 0 && (
            <p className="font-medium">
              {formatIDR(o.donation_total)} <span className="text-[11px] font-normal text-km-ink-muted">· {o.donation_count} donasi</span>
            </p>
          )}
          {o.settlement_count > 0 && (
            <p className={o.donation_count > 0 ? "text-[11px] text-km-ink-muted" : "font-medium"}>
              {formatIDR(settlementNet(o))}{" "}
              <span className="text-[11px] font-normal text-km-ink-muted">
                · {o.settlement_count} settlement (net)
              </span>
            </p>
          )}
        </td>
        <td className="px-3 py-2">
          {o.failed_count > 0 ? <Badge tone="danger">{o.failed_count} gagal</Badge> : <Badge tone="warn">Menunggu</Badge>}
        </td>
        <td className="px-3 py-2 text-right whitespace-nowrap">
          <Button variant="default" onClick={onToggle}>
            {expanded ? "Tutup" : "Rincian"}
          </Button>{" "}
          {onReject && (
            <Button variant="default" onClick={onReject}>
              Tolak
            </Button>
          )}{" "}
          <Button variant="primary" onClick={onMap} data-testid="km-pending-map">
            {o.linked_vihara ? "Proses ulang" : "Petakan"}
          </Button>
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-km-border bg-km-panel-soft">
          <td colSpan={4} className="px-3 py-2">
            <ul className="space-y-1 text-[11px]">
              {o.events.map((e) => (
                <li key={e.id} className="flex flex-wrap gap-2">
                  <span className="font-mono">{e.ref}</span>
                  <span>{e.event_type === "settlement" ? "Settlement (net)" : "Donasi"}</span>
                  {e.amount && <span>{formatIDR(e.amount)}</span>}
                  <span className="text-km-ink-muted">{new Date(e.created_at).toLocaleString("id-ID")}</span>
                  {e.last_error && <span className="text-km-red-ink">Gagal: {e.last_error}</span>}
                  {onRejectEvent && e.status === "gagal" && (
                    <button type="button" className="text-km-red-ink underline" onClick={() => onRejectEvent(e)}>
                      Tolak event ini
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

function MapModal({
  o,
  onClose,
  onDone,
}: {
  o: KmPendingOrganisasi;
  onClose: () => void;
  onDone: (message: string, tone: "success" | "error") => void;
}) {
  const [mode, setMode] = useState<"link" | "new">(o.linked_vihara || o.suggestions.length > 0 ? "link" : "new");
  // Saran hanya dipilihkan bila sangat mirip; selebihnya admin memilih sendiri.
  const yakin = o.suggestions[0] && o.suggestions[0].score >= 80 ? o.suggestions[0].id : null;
  const [viharaId, setViharaId] = useState<number | null>(o.linked_vihara?.id ?? yakin);
  const [entities, setEntities] = useState<MasterEntity[]>([]);
  const [entityId, setEntityId] = useState<number | null>(null);
  const [name, setName] = useState(o.km_name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viharas, setViharas] = useState<Vihara[]>([]);

  useEffect(() => {
    listEntities({ active: true })
      .then(setEntities)
      .catch(() => setEntities([]));
    listAllViharas({ active_only: true })
      .then(setViharas)
      .catch((e) => setError(e instanceof Error ? e.message : "Daftar organisasi gagal dimuat"));
  }, []);

  // Organisasi yang bisa ditautkan: aktif, bukan unit Umum, belum tertaut ke ULID lain.
  const pilihan = viharas.filter(
    (v) => v.active && !v.is_umum && (v.km_ulid === null || v.km_ulid === o.km_ulid),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await mapKmPending(
        o.km_ulid,
        mode === "link" ? { vihara_id: viharaId as number } : { entity_id: entityId as number, name: name.trim() },
      );
      const aksi = o.linked_vihara ? "Diproses ulang ke" : "Dipetakan ke";
      onDone(
        res.failed > 0
          ? `${aksi} ${res.vihara.code}. ${res.processed} diproses, ${res.failed} gagal — lihat rinciannya.`
          : `${aksi} ${res.vihara.code} — ${res.vihara.name}. ${res.processed} event diproses.`,
        res.failed > 0 ? "error" : "success",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memetakan");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={o.linked_vihara ? `Proses ulang "${o.km_name ?? o.km_ulid}"` : `Petakan "${o.km_name ?? o.km_ulid}"`}
      onClose={onClose}
      onSubmit={handleSubmit}
      width="max-w-lg"
      footer={
        <>
          <Button type="button" variant="default" onClick={onClose}>Batal</Button>
          <Button
            type="submit"
            variant="primary"
            disabled={pending || (mode === "link" ? !viharaId : !entityId || !name.trim())}
          >
            {pending ? "Memproses…" : o.linked_vihara ? "Proses ulang" : "Petakan & proses"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[12px] text-km-ink-soft">
          {[
            o.donation_count ? `${o.donation_count} donasi (${formatIDR(o.donation_total)})` : null,
            o.settlement_count ? `${o.settlement_count} settlement (net ${formatIDR(settlementNet(o))})` : null,
          ]
            .filter(Boolean)
            .join(" dan ")}{" "}
          akan diproses ke organisasi yang dipilih dan dicatat di yayasannya.
        </p>

        <div className="flex gap-4 text-[13px]">
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "link"} onChange={() => setMode("link")} />
            Organisasi yang sudah ada
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "new"} onChange={() => setMode("new")} disabled={!!o.linked_vihara} />
            Buat organisasi baru
          </label>
        </div>

        {o.linked_vihara ? (
          <Field label="Organisasi">
            <p className="rounded-lg border border-km-border bg-km-panel-soft px-3 py-2 text-[13px]">
              {o.linked_vihara.code} — {o.linked_vihara.name}
            </p>
            <p className="mt-1 text-[11px] text-km-ink-muted">
              ULID ini sudah tertaut ke organisasi tersebut; event yang tertahan akan diproses ulang ke sana. Pastikan
              penyebabnya sudah dibereskan (mis. rekening tujuan sudah benar di Master Rekening).
            </p>
          </Field>
        ) : mode === "link" ? (
          <Field label="Organisasi">
            {o.suggestions.length > 0 && (
              <p className="mb-1 text-[11px] text-km-ink-muted">
                Mungkin sama: {o.suggestions.map((s) => `${s.code} ${s.name} (${s.entity?.code ?? "-"})`).join(", ")}
              </p>
            )}
            <Select
              required
              value={viharaId ?? ""}
              onChange={(e) => setViharaId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— pilih organisasi —</option>
              {pilihan.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.entity?.code ?? "-"} · {v.code} — {v.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <>
            <Field label="Yayasan">
              <Select
                required
                value={entityId ?? ""}
                onChange={(e) => setEntityId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">— pilih yayasan —</option>
                {entities.map((en) => (
                  <option key={en.id} value={en.id}>
                    {en.code} — {en.legal_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Nama organisasi">
              <Input required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <p className="text-[11px] text-km-ink-muted">
              Kode dibuat otomatis. Rekening & data lain bisa dilengkapi nanti lewat Edit.
            </p>
          </>
        )}

        {error && (
          <p className="rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-[12px] text-km-red-ink whitespace-pre-line">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** Alasan unik event yang gagal diproses (mis. rekening tujuan tidak terdaftar). */
function alasanGagal(o: KmPendingOrganisasi): string[] {
  return [...new Set(o.events.filter((e) => e.status === "gagal" && e.last_error).map((e) => `${e.ref}: ${e.last_error}`))];
}

/** Total net settlement yang tertahan (amount event settlement = net). */
function settlementNet(o: KmPendingOrganisasi): number {
  return o.events
    .filter((e) => e.event_type === "settlement")
    .reduce((sum, e) => sum + Number(e.amount ?? 0), 0);
}
