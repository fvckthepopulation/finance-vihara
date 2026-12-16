/**
 * v41 — Keterbacaan Jurnal & detail pengeluaran (FV-15, FV-17, FV-18, FV-19).
 *
 * Empat laporan yang menyapu satu keluhan yang sama: data ada, tapi tidak
 * bisa ditelusuri. Jurnal tidak menyebut asal transaksinya, tanggalnya tampil
 * mentah, tombol detailnya terlalu kecil, dan pengeluaran yang sudah diinput
 * tidak punya tempat untuk dilihat ulang — termasuk lampiran buktinya, yang
 * justru dibutuhkan saat approval.
 */
import { test, expect } from "@playwright/test";
import { apiCall, apiToken, login, viharaIdsByCode } from "../fixtures/auth";
import { rekeningPengeluaran } from "../fixtures/rekening";
import { selectByLabelRegex } from "../fixtures/select";
import { uniq } from "../fixtures/uniq";

type Dibuat = { id: number; code: string };

test.describe.configure({ mode: "serial" });

test.describe("v41 jurnal & detail", () => {
  let token = "";
  let viharaVvg = 0;
  let rekening = 0;
  let pengeluaranId = 0;
  let bukti = "";

  test.beforeAll(async () => {
    token = await apiToken("admin");
    viharaVvg = (await viharaIdsByCode()).VVG;
    // Rekening untuk PENGELUARAN harus berakun 1120 sejak FV-56.
    rekening = await rekeningPengeluaran(token, viharaVvg);
  });

  test("FV-15: daftar pengeluaran punya Detail, isinya lengkap, lampiran terbuka", async ({
    page,
  }) => {
    bukti = uniq("E2E-DET");
    await login(page, "admin");
    await page.goto("/pembayaran");
    await page.getByTestId("form-vihara").selectOption(String(viharaVvg));

    await page.getByLabel("Jumlah (Rp) *").fill("88000");
    await selectByLabelRegex(page.getByLabel("Kategori Biaya *"), /Biaya Operasional/);
    await selectByLabelRegex(page.getByLabel("Nama Pengeluaran *"), /Biaya ATK/);
    await selectByLabelRegex(page.getByTestId("form-rekening"), /Mandiri/);
    await page.getByLabel("Dibayarkan kepada / PIC").fill("Toko Fotocopy");
    await page.getByLabel("No. Bukti / Referensi").fill(bukti);
    // PNG 1x1 yang sah, supaya cabang "tampilkan sebagai gambar" teruji.
    await page.getByTestId("form-lampiran").setInputFiles({
      name: "kuitansi.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await page.getByTestId("tombol-submit").click();
    await expect(page.getByText(/disimpan dan disetujui/)).toBeVisible({ timeout: 15_000 });

    const terakhir = await apiCall<{ data: Array<{ id: number }> }>(
      token,
      "/api/pembayaran?per_page=1",
    );
    pengeluaranId = terakhir.body.data[0].id;

    // Tombol Detail ada di barisnya.
    const tombol = page.getByTestId(`detail-pengeluaran-${pengeluaranId}`);
    await expect(tombol).toBeVisible({ timeout: 10_000 });
    await tombol.click();

    const modal = page.getByTestId("detail-pengeluaran");
    await expect(modal).toBeVisible({ timeout: 10_000 });

    // Seluruh isian form tampil, bukan sebagian.
    for (const label of [
      "Yayasan",
      "Organisasi",
      "Tanggal",
      "Jumlah",
      "Kategori Biaya",
      "Nama Pengeluaran",
      "Metode Pembayaran",
      "Transfer dari Rekening",
      "Dibayarkan kepada / PIC",
      "No. Bukti / Referensi",
    ]) {
      await expect(modal.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(modal).toContainText("Toko Fotocopy");
    await expect(modal).toContainText(bukti);

    // Penyetuju kini bagian dari jejak siklus, bukan field isian (FV-24).
    await expect(modal.getByTestId("detail-penyetuju")).toContainText("Disetujui oleh");

    // Lampiran gambar benar-benar termuat, bukan ikon rusak.
    const gambar = modal.getByTestId("lampiran-gambar");
    await expect(gambar).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(async () => gambar.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });

  test("FV-15: pengeluaran tanpa lampiran berkata 'Tidak ada lampiran', bukan error", async ({
    page,
  }) => {
    const tanpa = await apiCall<Dibuat>(token, "/api/pembayaran", {
      method: "POST",
      body: JSON.stringify({
        date: new Date().toLocaleDateString("en-CA"),
        method: "transfer",
        category: "biaya_operasional",
        name: "Biaya ATK",
        amount: 17000,
        vihara_id: viharaVvg,
        bank_account_id: rekening,
      }),
    });
    await apiCall(token, `/api/pembayaran/${tanpa.body.id}/post`, { method: "POST" });

    await login(page, "admin");
    await page.goto("/pembayaran");
    await page.getByTestId(`detail-pengeluaran-${tanpa.body.id}`).click();

    const modal = page.getByTestId("detail-pengeluaran");
    await expect(modal.getByTestId("tanpa-lampiran")).toHaveText("Tidak ada lampiran");
  });

  test("FV-17 & FV-19: tanggal terbaca dan tombol Detail layak klik", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/jurnal");

    const baris = page.locator("tbody tr").first();
    await expect(baris).toBeVisible({ timeout: 10_000 });

    // Tidak ada lagi stempel waktu mentah di mana pun di halaman.
    await expect(page.locator("body")).not.toContainText(/\d{4}-\d{2}-\d{2}T\d{2}:/);
    // Dan formatnya DD/MM/YYYY.
    await expect(baris.locator("td").first()).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);

    const detail = page.locator('[data-testid^="detail-je-"]').first();
    await expect(detail).toHaveText("Detail");
    const kotak = await detail.boundingBox();
    expect(kotak!.height, "tinggi area klik minimal 32px").toBeGreaterThanOrEqual(32);
  });

  test("FV-18/FV-67: jurnal menyebut sumber, vihara, dan bukti transaksinya", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/jurnal");

    const kolom = await page.locator("thead th").allTextContents();
    expect(kolom.map((t) => t.trim())).toContain("Organisasi");

    // Baris jurnal dari pengeluaran tadi menyebut jenis, kode, dan nama
    // pengeluarannya — bukan cuma nama kategori yang sama untuk semuanya.
    const baris = page.locator("tbody tr").filter({ hasText: bukti }).first();
    await expect(baris).toBeVisible({ timeout: 10_000 });
    await expect(baris).toContainText("Pengeluaran");
    await expect(baris).toContainText("Biaya ATK");
    await expect(baris).toContainText("Toko Fotocopy");
    await expect(baris).toContainText("Vipassan");

    // FV-67: tombol "Transaksi" dihapus — kolom Aksi seragam di semua
    // sumber. Bukti transaksi sumbernya tampil di Detail jurnal.
    await expect(baris.locator('[data-testid^="sumber-je-"]')).toHaveCount(0);
    await baris.getByRole("button", { name: "Detail" }).click();
    const modal = page.getByText(/^JE #\d+$/).locator("xpath=ancestor::div[contains(@class,'fixed')][1]");
    await expect(modal).toBeVisible({ timeout: 10_000 });
    await expect(modal).toContainText(bukti);
  });
});
