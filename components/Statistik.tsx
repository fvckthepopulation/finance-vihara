"use client";

import Link from "next/link";
import { PointerEvent, ReactNode, useEffect, useRef, useState } from "react";
import { Card, CardHeader } from "@/components/Card";

/** Bagian-bagian statistik Dashboard: kartu angka, batang rincian, grafik batang. */

export const fmtRp = (n: number) =>
  (Math.round(n) < 0 ? "−" : "") + "Rp " + Math.abs(Math.round(n)).toLocaleString("id-ID");

/** Warna seri grafik. Lolos uji buta warna dan kontras di atas panel putih. */
export const WARNA = { masuk: "#2B7FB8", keluar: "#D2691E" };

export function KartuAngka({
  label,
  nilai,
  ket,
  negatif = false,
  testId,
}: {
  label: string;
  nilai: string;
  ket?: ReactNode;
  negatif?: boolean;
  testId?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-km-border bg-km-panel px-3.5 py-3">
      <p className="text-[11px] text-km-ink-muted">{label}</p>
      <p
        data-testid={testId}
        className={`mt-0.5 break-words text-[17px] font-semibold leading-tight tabular-nums sm:text-[20px] ${
          negatif ? "text-km-red" : "text-km-ink"
        }`}
      >
        {nilai}
      </p>
      {ket && <p className="mt-1 text-[11px] text-km-ink-muted">{ket}</p>}
    </div>
  );
}

/** Kartu yang bisa diklik; `sorot` = ada yang perlu dikerjakan. */
export function KartuTautan({
  href,
  label,
  nilai,
  ket,
  ajakan,
  sorot = false,
  testId,
}: {
  href: string;
  label: string;
  nilai: string;
  ket: string;
  ajakan: string;
  sorot?: boolean;
  testId?: string;
}) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className={`group flex min-w-0 flex-col rounded-xl border px-3.5 py-3 transition ${
        sorot
          ? "border-km-amber bg-km-amber-soft hover:border-km-amber-ink"
          : "border-km-border bg-km-panel hover:border-km-border-strong"
      }`}
    >
      <span className={`text-[11px] ${sorot ? "text-km-amber-ink" : "text-km-ink-muted"}`}>{label}</span>
      <span className="mt-0.5 text-[17px] font-semibold tabular-nums text-km-ink">{nilai}</span>
      <span className={`text-[11px] ${sorot ? "text-km-amber-ink" : "text-km-ink-muted"}`}>{ket}</span>
      <span className="mt-auto pt-1.5 text-[11px] font-semibold text-km-accent group-hover:underline">
        {ajakan} ›
      </span>
    </Link>
  );
}

export function JudulBagian({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 mt-4 text-[13px] font-medium text-km-ink">{children}</h2>;
}

export function TautanDetail({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="shrink-0 text-[11px] font-semibold text-km-accent hover:underline">
      {children} ›
    </Link>
  );
}

const persen = (n: number, total: number) => {
  if (total <= 0) return "";
  const p = (n / total) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

/** Daftar baris dengan batang; panjang batang = persentasenya dari total. */
export function RincianBatang({
  judul,
  ket,
  kanan,
  baris,
  total,
  warna = WARNA.masuk,
  testId,
}: {
  judul: string;
  ket?: string;
  kanan?: ReactNode;
  baris: { key: string; label: string; nilai: number; jumlah?: number }[];
  total: number;
  warna?: string;
  testId?: string;
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader title={judul} subtitle={ket} right={kanan} />
      {baris.length === 0 ? (
        <Kosong />
      ) : (
        <ul className="px-4 py-2.5">
          {baris.map((b) => (
            <li key={b.key} className="py-1.5">
              <div className="flex items-baseline justify-between gap-3 text-[12px]">
                <span className="min-w-0 break-words text-km-ink-soft">
                  {b.label}
                  {b.jumlah != null && <span className="text-km-ink-muted"> · {b.jumlah} donasi</span>}
                </span>
                <span className="shrink-0 tabular-nums">
                  <span className="mr-2 text-km-ink-muted">{persen(b.nilai, total)}</span>
                  <span className="font-semibold text-km-ink">{fmtRp(b.nilai)}</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-km-bg">
                <div
                  className="h-1.5 rounded-full"
                  style={{ background: warna, width: `${total > 0 ? Math.min(100, Math.max(0, (b.nilai / total) * 100)) : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Kosong() {
  return <p className="px-4 py-6 text-center text-[12px] text-km-ink-muted">Belum ada data untuk periode ini</p>;
}

// ---------- Grafik batang ----------

type Seri = { label: string; warna: string };
type Titik = { sumbu: string; judul: string; nilai: number[]; ket?: string };

/** Angka sumbu yang pendek: 1,5 jt / 500 rb. */
const ringkas = (n: number) => {
  const f = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  const a = Math.abs(n);
  if (a >= 1e9) return `${f(n / 1e9)} M`;
  if (a >= 1e6) return `${f(n / 1e6)} jt`;
  if (a >= 1e3) return `${f(n / 1e3)} rb`;
  return f(n);
};

/** Jarak garis bantu yang bulat (1, 2, 2,5, 5 × 10ⁿ), sekitar 4 garis. */
function jarak(rentang: number): number {
  const kasar = rentang / 4;
  const pangkat = 10 ** Math.floor(Math.log10(kasar));
  const x = kasar / pangkat;
  return (x <= 1 ? 1 : x <= 2 ? 2 : x <= 2.5 ? 2.5 : x <= 5 ? 5 : 10) * pangkat;
}

const T = 190;
const ATAS = 10;
const BAWAH = 22;
const KIRI = 46;

export function GrafikBatang({
  titik,
  seri,
  aktif,
  labelGrafik,
  kolomPertama,
}: {
  titik: Titik[];
  seri: Seri[];
  /** Indeks titik yang ditandai (bulan yang sedang dibuka). */
  aktif?: number;
  labelGrafik: string;
  kolomPertama: string;
}) {
  const wadah = useRef<HTMLDivElement>(null);
  const [lebar, setLebar] = useState(0);
  const [pilih, setPilih] = useState<number | null>(null);

  useEffect(() => {
    const el = wadah.current;
    if (!el) return;
    const ukur = new ResizeObserver(([e]) => setLebar(e.contentRect.width));
    ukur.observe(el);
    return () => ukur.disconnect();
  }, []);

  const semua = titik.flatMap((t) => t.nilai);
  const maks = Math.max(0, ...semua);
  const min = Math.min(0, ...semua);
  if (maks === 0 && min === 0) return <Kosong />;

  const langkah = jarak(maks - min);
  const atas = Math.ceil(maks / langkah) * langkah;
  const dasar = Math.floor(min / langkah) * langkah;
  const garis = Array.from({ length: Math.round((atas - dasar) / langkah) + 1 }, (_, i) => dasar + i * langkah);
  const y = (n: number) => ATAS + ((atas - n) / (atas - dasar)) * (T - ATAS - BAWAH);

  const petak = Math.max(0, lebar - KIRI) / titik.length;
  const sela = 2;
  const tebal = Math.min(24, Math.max(2, (petak * 0.7 - sela * (seri.length - 1)) / seri.length));
  const grup = tebal * seri.length + sela * (seri.length - 1);
  // Label sumbu dijarangkan bila tidak muat (31 hari di layar HP).
  const lompat = Math.max(1, Math.ceil(24 / Math.max(1, petak)));
  const xGrup = (i: number) => KIRI + i * petak + (petak - grup) / 2;

  const batang = (x: number, n: number) => {
    const [a, b] = n >= 0 ? [y(n), y(0)] : [y(0), y(n)];
    const r = Math.min(3, tebal / 2, Math.abs(b - a));
    return n >= 0
      ? `M${x},${b}V${a + r}Q${x},${a} ${x + r},${a}H${x + tebal - r}Q${x + tebal},${a} ${x + tebal},${a + r}V${b}Z`
      : `M${x},${a}V${b - r}Q${x},${b} ${x + r},${b}H${x + tebal - r}Q${x + tebal},${b} ${x + tebal},${b - r}V${a}Z`;
  };

  const arahkan = (e: PointerEvent<SVGSVGElement>) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - KIRI) / petak);
    setPilih(i >= 0 && i < titik.length ? i : null);
  };
  const t = pilih != null ? titik[pilih] : null;

  return (
    <div className="px-4 py-3">
      {seri.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-4 text-[11px] text-km-ink-soft">
          {seri.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.warna }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div ref={wadah} className="relative" style={{ height: T }}>
        {lebar > 0 && (
          <svg
            width={lebar}
            height={T}
            role="img"
            aria-label={labelGrafik}
            tabIndex={0}
            className="block rounded outline-offset-2"
            onPointerMove={arahkan}
            onPointerDown={arahkan}
            onPointerLeave={(e) => e.pointerType === "mouse" && setPilih(null)}
            onBlur={() => setPilih(null)}
            onKeyDown={(e) => {
              const geser = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (geser) {
                e.preventDefault();
                setPilih((p) => Math.min(titik.length - 1, Math.max(0, p == null ? (geser > 0 ? 0 : titik.length - 1) : p + geser)));
              }
              if (e.key === "Escape") setPilih(null);
            }}
          >
            {(pilih ?? aktif) != null && (
              <rect x={KIRI + (pilih ?? aktif)! * petak} y={ATAS} width={petak} height={T - ATAS - BAWAH} fill="var(--km-bg)" />
            )}
            {garis.map((g) => (
              <g key={g}>
                <line x1={KIRI} x2={lebar} y1={y(g)} y2={y(g)} stroke={g === 0 ? "var(--km-border-strong)" : "var(--km-border)"} strokeWidth={g === 0 ? 1 : 0.5} />
                <text x={KIRI - 6} y={y(g) + 3.5} textAnchor="end" fontSize={10} fill="var(--km-ink-soft)">{ringkas(g)}</text>
              </g>
            ))}
            {titik.map((p, i) => (
              <g key={i}>
                {p.nilai.map((n, j) => n !== 0 && <path key={j} d={batang(xGrup(i) + j * (tebal + sela), n)} fill={seri[j].warna} />)}
                {i % lompat === 0 && (
                  <text
                    x={KIRI + i * petak + petak / 2}
                    y={T - 6}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={i === aktif ? 700 : 400}
                    fill={i === aktif ? "var(--km-ink)" : "var(--km-ink-soft)"}
                  >
                    {p.sumbu}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
        {t && pilih != null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-max max-w-[210px] rounded-lg border border-km-border-strong bg-km-panel px-2.5 py-1.5 text-[11px] shadow-sm"
            style={
              pilih < titik.length / 2
                ? { left: Math.min(KIRI + (pilih + 1) * petak + 6, Math.max(0, lebar - 210)) }
                : { right: Math.min(lebar - KIRI - pilih * petak + 6, Math.max(0, lebar - 210)) }
            }
          >
            <p className="font-medium text-km-ink">{t.judul}</p>
            {seri.map((s, j) => (
              <p key={s.label} className="flex items-center gap-1.5 text-km-ink-soft">
                <span className="h-2 w-2 rounded-sm" style={{ background: s.warna }} />
                {s.label}
                <span className="ml-auto pl-3 font-semibold tabular-nums text-km-ink">{fmtRp(t.nilai[j])}</span>
              </p>
            ))}
            {t.ket && <p className="text-km-ink-muted">{t.ket}</p>}
          </div>
        )}
      </div>
      <details className="mt-1 text-[11px] text-km-ink-soft">
        <summary className="w-fit cursor-pointer select-none font-semibold text-km-accent">Lihat angkanya</summary>
        <div className="mt-1.5 overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-km-border text-km-ink-muted">
                <th className="py-1 text-left font-medium">{kolomPertama}</th>
                {seri.map((s) => <th key={s.label} className="py-1 text-right font-medium">{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {titik.map((p) => (
                <tr key={p.judul} className="border-b border-km-border last:border-0">
                  <td className="py-1">{p.judul}</td>
                  {p.nilai.map((n, j) => <td key={j} className="py-1 text-right tabular-nums">{fmtRp(n)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
