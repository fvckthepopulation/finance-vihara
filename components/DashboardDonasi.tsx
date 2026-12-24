"use client";

import { Card, CardHeader } from "@/components/Card";
import {
  fmtRp, GrafikBatang, JudulBagian, KartuAngka, KartuTautan, Kosong, RincianBatang, TautanDetail, WARNA,
} from "@/components/Statistik";
import { DashboardDonasi as Data, LABEL_ASAL, PeriodeDashboard } from "@/lib/dashboard";
import { fmtTanggal, NAMA_BULAN } from "@/lib/tanggal";

/** API memberi "(tanpa nama)" / "(tanpa nama program)" untuk donasi tanpa program. */
const namaProgram = (n: string) => (n.startsWith("(tanpa nama") ? "Tanpa nama program" : n);

/** Tab Donasi: totalnya sama dengan Penerimaan Dana Umat untuk periode yang sama. */
export function DashboardDonasi({ data, periode }: { data: Data; periode: PeriodeDashboard }) {
  const bulanan = periode.mode === "bulan";
  const namaBulan = NAMA_BULAN[periode.month - 1];
  const p = data.posisi_km;
  // Halaman tujuan membuka periode yang sama dengan yang sedang dilihat.
  const dana = (q: string) =>
    `/dana?${q}&year=${periode.year}${bulanan ? `&mode=bulan&month=${periode.month}` : ""}`;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KartuAngka label="Total donasi" nilai={fmtRp(data.total)} ket="sebelum potongan komisi KM" testId="donasi-total" />
        <KartuAngka label="Jumlah donasi" nilai={data.jumlah.toLocaleString("id-ID")} testId="donasi-jumlah" />
        <KartuAngka label="Rata-rata per donasi" nilai={fmtRp(data.rata_rata)} testId="donasi-rata" />
        <KartuAngka
          label="Donatur"
          nilai={data.donatur.toLocaleString("id-ID")}
          ket={
            data.tanpa_nama > 0
              ? `perkiraan · ${data.tanpa_nama} donasi tanpa nama`
              : "perkiraan, dari no. telepon atau nama"
          }
          testId="donasi-donatur"
        />
      </div>
      {data.suspense.count > 0 && (
        <p className="mt-2 rounded-lg border border-km-amber bg-km-amber-soft px-3 py-2 text-[12px] text-km-amber-ink">
          {data.suspense.count} donasi ({fmtRp(data.suspense.total)}) belum teridentifikasi, jadi belum masuk total di atas.
        </p>
      )}

      <JudulBagian>
        Posisi uang donasi KalyanaMitta <span className="font-normal text-km-ink-muted">· sebelum potongan</span>
      </JudulBagian>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <KartuTautan
          href={dana("status=paid")}
          testId="donasi-posisi-paid"
          label="1. Masih di KalyanaMitta"
          nilai={fmtRp(p.paid.total)}
          ket={`${p.paid.jumlah} donasi`}
          ajakan="Lihat donasinya"
        />
        <KartuTautan
          href={dana("status=ditransfer")}
          testId="donasi-posisi-ditransfer"
          label="2. Sudah ditransfer, belum dicocokkan"
          nilai={fmtRp(p.ditransfer.total)}
          ket={`${p.ditransfer.jumlah} donasi`}
          ajakan="Lihat donasinya"
          sorot={p.ditransfer.jumlah > 0}
        />
        <KartuTautan
          href={dana("status=settled")}
          testId="donasi-posisi-settled"
          label="3. Sudah dicocokkan"
          nilai={fmtRp(p.settled.total)}
          ket={`${p.settled.jumlah} donasi`}
          ajakan="Lihat donasinya"
        />
      </div>

      <Card className="mt-4" data-testid="donasi-tren">
        <CardHeader title={bulanan ? `Donasi per hari, ${namaBulan} ${periode.year}` : `Donasi per bulan, ${periode.year}`} />
        <GrafikBatang
          titik={data.tren.map((t) => ({
            sumbu: bulanan ? String(t.ke) : NAMA_BULAN[t.ke - 1].slice(0, 3),
            judul: bulanan ? `${t.ke} ${namaBulan} ${periode.year}` : `${NAMA_BULAN[t.ke - 1]} ${periode.year}`,
            nilai: [t.total],
            ket: `${t.jumlah} donasi`,
          }))}
          seri={[{ label: "Donasi", warna: WARNA.masuk }]}
          labelGrafik={`Grafik batang donasi per ${bulanan ? `hari bulan ${namaBulan}` : "bulan tahun"} ${periode.year}. Angkanya ada di tabel di bawah grafik.`}
          kolomPertama={bulanan ? "Tanggal" : "Bulan"}
        />
      </Card>

      <div className="mt-2.5 grid items-start gap-2.5 md:grid-cols-2">
        <RincianBatang
          judul="Program donasi terbesar"
          testId="donasi-program"
          ket={data.jumlah_program > data.program.length ? `${data.program.length} terbesar dari ${data.jumlah_program} program` : undefined}
          total={data.total}
          baris={data.program.map((x) => ({ key: x.label, label: namaProgram(x.label), nilai: x.total, jumlah: x.count }))}
        />
        <Card data-testid="donasi-terbaru">
          <CardHeader title="Donasi terbaru" right={<TautanDetail href={dana("tampilan=kategori")}>Semua donasi</TautanDetail>} />
          {data.terbaru.length === 0 ? (
            <Kosong />
          ) : (
            <ul className="px-4 py-1.5">
              {data.terbaru.map((d) => (
                <li key={d.id} className="flex items-baseline justify-between gap-3 border-b border-km-border py-2 text-[12px] last:border-0">
                  <span className="min-w-0 break-words text-km-ink">
                    {d.donatur || "Tanpa nama"}
                    <span className="block text-[11px] text-km-ink-muted">
                      {fmtTanggal(d.tanggal)} · {namaProgram(d.program)} · {LABEL_ASAL[d.asal] ?? d.asal}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-km-ink">{fmtRp(d.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <RincianBatang
          judul="Asal donasi"
          testId="donasi-asal"
          total={data.total}
          baris={data.asal.map((a) => ({ key: a.key, label: LABEL_ASAL[a.key], nilai: a.total, jumlah: a.count }))}
        />
        <RincianBatang
          judul="Donasi per kategori dana"
          testId="donasi-kategori"
          total={data.total}
          baris={data.kategori.map((k) => ({ key: k.key, label: k.label, nilai: k.total, jumlah: k.count }))}
        />
      </div>
    </>
  );
}
