"use client";

import { Card, CardHeader } from "@/components/Card";
import {
  fmtRp, GrafikBatang, JudulBagian, KartuAngka, KartuTautan, RincianBatang, TautanDetail, WARNA,
} from "@/components/Statistik";
import { AsalKey, DashboardSummary, LABEL_ASAL, PeriodeDashboard } from "@/lib/dashboard";
import { fmtTanggal, NAMA_BULAN } from "@/lib/tanggal";
import { useAuth } from "@/lib/useAuth";

const ASAL: AsalKey[] = ["platform", "transfer", "tunai", "lainnya"];

/**
 * Keterangan kartu Total pengeluaran. Komisi KalyanaMitta tercatat otomatis
 * (tidak diinput pengurus), jadi disebut supaya angkanya tidak membingungkan.
 */
function ketPengeluaran({ count, komisi_km, by_dana }: DashboardSummary["pengeluaran"]): string {
  const jumlah = `${count} transaksi`;
  if (!komisi_km || komisi_km < 0) return jumlah;
  return by_dana.length === 1
    ? `${jumlah}, semuanya komisi KalyanaMitta`
    : `${jumlah}, termasuk komisi KalyanaMitta ${fmtRp(komisi_km).replace(" ", "\u00A0")}`; // Rp dan angkanya tetap sebaris
}

/** Tab Ringkasan: totalnya sama dengan Laporan Keuangan untuk periode yang sama. */
export function DashboardRingkasan({ data, periode }: { data: DashboardSummary; periode: PeriodeDashboard }) {
  const { can } = useAuth();
  const { penerimaan: masuk, pengeluaran: keluar, saldo_kas: kas, perlu_dikerjakan: kerja } = data;
  const adaKerja = kerja.di_km || kerja.ditransfer || kerja.persetujuan != null;

  return (
    <>
      <div className={`grid grid-cols-2 gap-2.5 ${kas ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {kas && (
          <KartuAngka
            label="Saldo kas dan bank"
            nilai={fmtRp(kas.total)}
            negatif={kas.total < 0}
            ket={`per hari ini, ${fmtTanggal(kas.per)}`}
            testId="dashboard-saldo-kas"
          />
        )}
        <KartuAngka
          label="Total penerimaan"
          nilai={fmtRp(masuk.total)}
          ket={`${masuk.count} transaksi`}
          testId="dashboard-total-penerimaan"
        />
        <KartuAngka
          label="Total pengeluaran"
          nilai={fmtRp(keluar.total)}
          ket={ketPengeluaran(keluar)}
          testId="dashboard-total-pengeluaran"
        />
        <KartuAngka
          label="Selisih"
          nilai={fmtRp(data.selisih)}
          negatif={data.selisih < 0}
          ket={
            data.selisih === 0
              ? "penerimaan dikurangi pengeluaran"
              : data.selisih > 0 ? "penerimaan lebih besar" : "pengeluaran lebih besar"
          }
          testId="dashboard-selisih"
        />
      </div>
      {masuk.suspense.count > 0 && (
        <p className="mt-2 rounded-lg border border-km-amber bg-km-amber-soft px-3 py-2 text-[12px] text-km-amber-ink">
          {masuk.suspense.count} donasi ({fmtRp(masuk.suspense.total)}) belum teridentifikasi, jadi belum masuk total penerimaan.
        </p>
      )}

      {adaKerja && (
        <>
          <JudulBagian>
            Perlu dikerjakan <span className="font-normal text-km-ink-muted">· keadaan hari ini</span>
          </JudulBagian>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {kerja.di_km && (
              <KartuTautan
                href="/dana?status=paid"
                testId="dashboard-donasi-km"
                label="Masih di KalyanaMitta"
                nilai={fmtRp(kerja.di_km.total)}
                ket={
                  kerja.di_km.jumlah === 0
                    ? "Tidak ada yang menunggu"
                    : `${kerja.di_km.jumlah} donasi, ${kerja.di_km.komisi != null ? "sudah dipotong komisi" : "sebelum potongan KM"}`
                }
                ajakan="Lihat donasinya"
              />
            )}
            {kerja.ditransfer && (
              <KartuTautan
                href="/dana?status=ditransfer"
                testId="dashboard-transfer-km"
                label="Sudah ditransfer KM, belum dicocokkan"
                nilai={fmtRp(kerja.ditransfer.total)}
                ket={kerja.ditransfer.jumlah > 0 ? `${kerja.ditransfer.jumlah} transfer, sudah dipotong komisi` : "Tidak ada yang menunggu"}
                ajakan={kerja.ditransfer.jumlah > 0 && can("reconcile.view") ? "Cocokkan" : "Lihat transfernya"}
                sorot={kerja.ditransfer.jumlah > 0}
              />
            )}
            {kerja.persetujuan != null && (
              <KartuTautan
                href="/persetujuan"
                testId="dashboard-persetujuan"
                label="Menunggu persetujuan"
                nilai={`${kerja.persetujuan} transaksi`}
                ket={kerja.persetujuan > 0 ? "belum masuk laporan sebelum disetujui" : "Tidak ada yang menunggu"}
                ajakan="Buka Persetujuan"
                sorot={kerja.persetujuan > 0}
              />
            )}
          </div>
        </>
      )}

      <Card className="mt-4" data-testid="dashboard-tren">
        <CardHeader
          title={`Penerimaan dan pengeluaran per bulan, ${periode.year}`}
          right={can("reports.pl.view") && <TautanDetail href="/laporan">Laporan Keuangan</TautanDetail>}
        />
        <GrafikBatang
          titik={data.tren.map((t) => ({
            sumbu: NAMA_BULAN[t.bulan - 1].slice(0, 3),
            judul: `${NAMA_BULAN[t.bulan - 1]} ${periode.year}`,
            nilai: [t.masuk, t.keluar],
          }))}
          seri={[{ label: "Penerimaan", warna: WARNA.masuk }, { label: "Pengeluaran", warna: WARNA.keluar }]}
          aktif={periode.mode === "bulan" ? periode.month - 1 : undefined}
          labelGrafik={`Grafik batang penerimaan dan pengeluaran per bulan tahun ${periode.year}. Angkanya ada di tabel di bawah grafik.`}
          kolomPertama="Bulan"
        />
      </Card>

      <div className="mt-2.5 grid items-start gap-2.5 md:grid-cols-2">
        <RincianBatang
          judul="Asal penerimaan"
          testId="dashboard-asal"
          total={masuk.total}
          baris={ASAL.filter((k) => k !== "lainnya" || masuk.by_channel.lainnya?.total)
            .map((k) => ({ key: k, label: LABEL_ASAL[k], nilai: masuk.by_channel[k].total }))}
        />
        <RincianBatang
          judul="Penerimaan per kategori dana"
          testId="dashboard-kategori"
          total={masuk.total}
          kanan={can("penerimaan.view") && <TautanDetail href="/dana?tampilan=kategori">Rincian</TautanDetail>}
          baris={masuk.by_category.map((k) => ({ key: k.category, label: k.label, nilai: k.total }))}
        />
        <div className="md:col-span-2">
          <RincianBatang
            judul="Pengeluaran per kategori"
            ket={
              (keluar.komisi_km ?? 0) > 0
                ? "Biaya layanan aplikasi dibayar umat, jadi bukan pengeluaran organisasi."
                : undefined
            }
            testId="dashboard-pengeluaran"
            warna={WARNA.keluar}
            total={keluar.total}
            kanan={can("pembayaran.view") && <TautanDetail href="/pengeluaran">Daftar Pengeluaran</TautanDetail>}
            baris={keluar.by_dana.map((d) => ({ key: d.dana, label: d.dana, nilai: d.total }))}
          />
        </div>
      </div>
    </>
  );
}
