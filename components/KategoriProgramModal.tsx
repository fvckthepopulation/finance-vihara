"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { DanaTag, danaCategoryLabel } from "@/components/DanaTag";
import { Field, Select } from "@/components/Field";
import { Modal } from "@/components/Modal";
import {
  aturKategoriProgram,
  getKategoriProgram,
  KategoriOrganisasi,
  KmProgram,
  RiwayatKategori,
} from "@/lib/kmProgram";
import { fmtTanggal } from "@/lib/tanggal";

const PILIHAN = [
  { key: "dana_operasional", terikat: false },
  { key: "dana_paramita", terikat: false },
  { key: "dana_bhikkhu", terikat: true },
  { key: "dana_perayaan", terikat: true },
];
const terikat = (k: string) => PILIHAN.find((p) => p.key === k)?.terikat ?? false;
const fmtRp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");

/**
 * Mengatur kategori dana satu program KM di satu organisasi: untuk donasi
 * berikutnya, dan bila dicentang juga donasi yang sudah masuk.
 */
export function KategoriProgramModal({
  program,
  viharaId,
  onClose,
  onDone,
}: {
  program: KmProgram;
  /** Organisasi yang sedang dipilih di halaman; null = semua. */
  viharaId: number | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [organisasi, setOrganisasi] = useState<KategoriOrganisasi[] | null>(null);
  const [riwayat, setRiwayat] = useState<RiwayatKategori[]>([]);
  const [orgId, setOrgId] = useState<number | null>(null);
  const [kategori, setKategori] = useState("");
  const [pindahkan, setPindahkan] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pilihOrganisasi(o: KategoriOrganisasi | undefined) {
    setOrgId(o?.vihara_id ?? null);
    setKategori(o?.kategori ?? "");
    setPindahkan(false);
    setError(null);
  }

  useEffect(() => {
    let alive = true;
    getKategoriProgram(program.id)
      .then((r) => {
        if (!alive) return;
        setOrganisasi(r.organisasi);
        setRiwayat(r.riwayat);
        pilihOrganisasi(
          r.organisasi.length === 1 ? r.organisasi[0] : r.organisasi.find((o) => o.vihara_id === viharaId),
        );
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat"));
    return () => {
      alive = false;
    };
  }, [program.id, viharaId]);

  const org = organisasi?.find((o) => o.vihara_id === orgId);
  const riwayatOrg = riwayat.filter((r) => r.vihara_id === orgId);

  // Donasi lama yang kategorinya berbeda dari pilihan ini.
  const beda = (org?.donasi ?? []).filter((d) => d.category !== (kategori || d.kategori_km || d.category));
  const jumlah = beda.reduce((n, d) => n + d.count - d.terkunci, 0);
  const total = beda.reduce((n, d) => n + d.total - d.total_terkunci, 0);
  const terkunci = beda.reduce((n, d) => n + d.terkunci, 0);
  const melepas = beda.some((d) => terikat(d.category) && !terikat(kategori || d.kategori_km || d.category));
  const berubah = org != null && ((org.kategori ?? "") !== kategori || (pindahkan && jumlah > 0));

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    if (!org) return;
    setPending(true);
    setError(null);
    try {
      const r = await aturKategoriProgram(program.id, {
        vihara_id: org.vihara_id,
        kategori: kategori || null,
        pindahkan: pindahkan && jumlah > 0,
      });
      const tujuan = kategori ? danaCategoryLabel(kategori) : "kategori dari KalyanaMitta";
      onDone(
        `Donasi "${program.name}" berikutnya masuk ${tujuan}.` +
          (r.dipindahkan ? ` ${r.dipindahkan} donasi lama (${fmtRp(r.total)}) ikut dipindahkan.` : "") +
          (r.biaya ? ` ${r.biaya} pengeluaran lama (${fmtRp(r.dilepas)}) kini memakai dana ini.` : "") +
          (r.biaya_terkunci ? ` ${r.biaya_terkunci} pengeluaran di periode tutup buku tidak ikut dihitung.` : ""),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={`Kategori dana "${program.name}"`}
      onClose={onClose}
      onSubmit={simpan}
      width="max-w-md"
      testId="kategori-program"
      footer={
        <>
          <Button type="button" variant="default" onClick={onClose}>Batal</Button>
          <Button type="submit" variant="primary" disabled={pending || !berubah}>
            {pending ? "Menyimpan…" : "Simpan"}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[12px]">
        {!organisasi && !error && <p className="text-km-ink-muted">Memuat…</p>}
        {organisasi && (
          <>
            {organisasi.length > 1 ? (
              <Field label="Organisasi">
                <Select
                  required
                  value={orgId ?? ""}
                  onChange={(e) => pilihOrganisasi(organisasi.find((o) => o.vihara_id === Number(e.target.value)))}
                >
                  <option value="">— pilih organisasi —</option>
                  {organisasi.map((o) => (
                    <option key={o.vihara_id} value={o.vihara_id}>{o.name}</option>
                  ))}
                </Select>
              </Field>
            ) : (
              <p className="text-km-ink-muted">
                Berlaku di <strong className="font-medium text-km-ink">{org?.name}</strong>
              </p>
            )}

            {org && (
              <>
                <Field label="Kategori dana untuk donasi berikutnya">
                  <Select
                    data-testid="kategori-program-pilih"
                    value={kategori}
                    onChange={(e) => {
                      setKategori(e.target.value);
                      setPindahkan(false);
                    }}
                  >
                    <option value="">Ikuti kategori dari KalyanaMitta</option>
                    {PILIHAN.map((p) => (
                      <option key={p.key} value={p.key}>
                        {danaCategoryLabel(p.key)} ({p.terikat ? "Dengan" : "Tanpa"} Pembatasan)
                      </option>
                    ))}
                  </Select>
                </Field>

                {jumlah > 0 && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-km-border bg-km-panel-soft px-3 py-2">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      data-testid="kategori-program-pindahkan"
                      checked={pindahkan}
                      onChange={(e) => setPindahkan(e.target.checked)}
                    />
                    <span>
                      Pindahkan juga {jumlah} donasi yang sudah masuk ({fmtRp(total)})
                      <span className="block text-[11px] text-km-ink-muted">
                        Total penerimaan tidak berubah. Kalau jenis pembatasannya berbeda, jurnal koreksinya dibuat
                        otomatis.
                        {beda.some((d) => terikat(kategori || d.kategori_km || d.category)) &&
                          " Pengeluaran sejenis yang sudah tercatat sejak donasinya masuk ikut memakai dana ini."}
                      </span>
                    </span>
                  </label>
                )}
                {terkunci > 0 && (
                  <p className="text-[11px] text-km-ink-muted">
                    {terkunci} donasi di periode yang sudah tutup buku tetap di kategori lamanya.
                  </p>
                )}
                {pindahkan && melepas && (
                  <p className="rounded-lg border border-km-amber bg-km-amber-soft px-3 py-2 text-km-amber-ink">
                    Donasi ini diterima untuk tujuan tertentu (Dengan Pembatasan). Pastikan organisasi memang boleh
                    memakainya untuk keperluan lain.
                  </p>
                )}

                {riwayatOrg.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-km-ink-muted">Riwayat perubahan</p>
                    <ul className="divide-y divide-km-border rounded-lg border border-km-border">
                      {riwayatOrg.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-[11px]">
                          {r.kategori ? <DanaTag category={r.kategori} /> : <span>Ikut KalyanaMitta</span>}
                          {r.dipindahkan > 0 && <span>{r.dipindahkan} donasi dipindahkan</span>}
                          <span className="ml-auto text-km-ink-muted">
                            {r.oleh ?? "—"} · {fmtTanggal(r.pada)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </>
        )}
        {error && (
          <p className="rounded-lg border border-km-red bg-km-red-soft px-3 py-2 text-km-red-ink">{error}</p>
        )}
      </div>
    </Modal>
  );
}
