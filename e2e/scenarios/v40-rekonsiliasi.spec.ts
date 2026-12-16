/**
 * v40 — Rekonsiliasi (/rekonsiliasi + /rekonsiliasi/[id]).
 * Yang diuji (vihara VVG):
 *  1. Halaman utama: 3 kartu ringkasan (Bank / 1160 Piutang KalyanaMitta / 2310 Suspense)
 *     + 3 tab; tab PG default menampilkan "Saldo Akun 1160".
 *  2. Alur suspense: seed penerimaan donasi_belum_teridentifikasi via API →
 *     tampil di tab suspense → Identifikasi → reklasifikasi → toast + baris hilang.
 *  3. Alur run bank: seed penerimaan transfer via API → buka run → unggah
 *     file koran berisi mutasi dengan jumlah sama → auto-match → Terapkan
 *     Semua Match; unggah ulang file yang sama dilewati; baris biaya tanpa
 *     dokumen di tab Uang Keluar bisa ditandai + Jurnal lalu dibatalkan.
 * Idempotent: jumlah/desk unik per run. Run yang sudah COMPLETED mengunci slot
 * bank+bulan (422 → run_id), jadi test memilih bank yang run bulan berjalannya
 * belum completed; bila semua terkunci, fallback buat run bulan lampau via API.
 */
import { test, expect, Page } from "@playwright/test";
import { login, pickViharaVVG, viharaIdsByCode } from "../fixtures/auth";
import { uniq, today } from "../fixtures/uniq";

const API = process.env.E2E_API_URL ?? "http://localhost:8500";

const fmtRp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");

/** Jumlah unik per run supaya baris mudah ditemukan & gak bentrok antar run. */
function uniqAmount(base: number): number {
  return base + (Date.now() % 900_000);
}

async function getToken(page: Page): Promise<string> {
  const token = await page.evaluate(() => window.localStorage.getItem("vf_token"));
  if (!token) throw new Error("vf_token tidak ditemukan di localStorage — login dulu");
  return token;
}

/** File rekening koran gaya bank (Kredit = uang masuk, Debet = uang keluar). */
function fileKoran(rows: { date: string; desc: string; masuk?: number; keluar?: number }[]) {
  const isi = ["Tanggal,Keterangan,Debet,Kredit"]
    .concat(rows.map((r) => `${r.date},${r.desc},${r.keluar ?? 0},${r.masuk ?? 0}`))
    .join("\n");
  return { name: "koran-e2e.csv", mimeType: "text/csv", buffer: Buffer.from(isi + "\n") };
}

function authHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

type BankAccount = { id: number; vihara_id: number; account_number: string; bank_name: string };

/**
 * Rekening yang boleh dipakai VVG. Sejak FV-36 rekening milik YAYASAN dan
 * dipakai bersama, jadi penyaringnya vihara pengguna — bukan lagi kolom
 * vihara_id di rekening itu sendiri.
 */
async function getVvgBanks(page: Page, token: string): Promise<BankAccount[]> {
  const vvg = (await viharaIdsByCode()).VVG;
  const res = await page.request.get(
    `${API}/api/masters/vihara-bank-accounts?vihara_id=${vvg}`,
    { headers: authHeaders(token) },
  );
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { data: BankAccount[] };
  if (!body.data.some((b) => b.account_number === "6280-3488-88")) {
    throw new Error("Rekening BCA VVG (6280-3488-88) tidak ditemukan");
  }

  return body.data;
}

/** Buat + post penerimaan transfer via API (seed data test). */
async function seedPenerimaan(
  page: Page,
  token: string,
  opts: {
    bankAccountId: number;
    viharaId: number;
    date: string;
    category: string;
    amount: number;
    description: string;
    sourceName: string;
  },
): Promise<void> {
  const createRes = await page.request.post(`${API}/api/penerimaan`, {
    headers: authHeaders(token),
    data: {
      date: opts.date,
      method: "transfer",
      bank_account_id: opts.bankAccountId,
      category: opts.category,
      // Nama wajib bila kategorinya punya nama di master (FV-79);
      // Donasi Belum Teridentifikasi memang tidak punya.
      ...(opts.category === "dana_operasional" ? { name: "Dana Pepao" } : {}),
      amount: opts.amount,
      source_name: opts.sourceName,
      description: opts.description,
      vihara_id: opts.viharaId,
    },
  });
  expect(createRes.ok(), `create penerimaan: ${createRes.status()} ${await createRes.text()}`).toBeTruthy();
  const created = (await createRes.json()) as { id: number };
  const postRes = await page.request.post(`${API}/api/penerimaan/${created.id}/post`, {
    headers: authHeaders(token),
  });
  expect(postRes.ok(), `post penerimaan: ${postRes.status()} ${await postRes.text()}`).toBeTruthy();
}

type RunSummary = { id: number; bank_account_id: number; period_month: string; status: string };

async function getRuns(page: Page, token: string, viharaId: number): Promise<RunSummary[]> {
  const res = await page.request.get(`${API}/api/reconciliation?vihara_id=${viharaId}`, {
    headers: authHeaders(token),
  });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { runs: RunSummary[] };
  return body.runs;
}

test.describe("v40 rekonsiliasi", () => {
  test("halaman utama: 3 kartu ringkasan + 3 tab, PG tab tampil Saldo 1160", async ({ page }) => {
    await login(page, "admin");
    await pickViharaVVG(page);
    await page.goto("/rekonsiliasi");

    // 3 kartu ringkasan.
    await expect(page.getByText("Rekonsiliasi Bank").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("1160 · Piutang KalyanaMitta")).toBeVisible();
    await expect(page.getByText("2310 · Suspense")).toBeVisible();
    await expect(page.getByText("Dana Belum Teridentifikasi").first()).toBeVisible();

    // 3 tab.
    await expect(page.getByRole("button", { name: "Piutang KalyanaMitta" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Rekonsiliasi Bank" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Dana Belum Teridentifikasi" })).toBeVisible();

    // Tab PG default: kotak saldo 1160 + stat box.
    await expect(page.getByText("Saldo Akun 1160 (Saat Ini)")).toBeVisible();
    await expect(page.getByText("Total Donasi Masuk (Gross)")).toBeVisible();
  });

  test("suspense: seed via API → Identifikasi → reklasifikasi → baris hilang", async ({ page }) => {
    await login(page, "admin");
    await pickViharaVVG(page);
    // Perlu satu page load ber-token untuk request API.
    await page.goto("/rekonsiliasi");

    const token = await getToken(page);
    const banks = await getVvgBanks(page, token);
    const bca = banks.find((b) => b.account_number === "6280-3488-88")!;

    const amount = uniqAmount(2_000_000);
    const desc = uniq("SUSP-E2E");
    await seedPenerimaan(page, token, {
      bankAccountId: bca.id,
      viharaId: (await viharaIdsByCode()).VVG,
      date: today(),
      category: "donasi_belum_teridentifikasi",
      amount,
      description: desc,
      sourceName: "Transfer tak dikenal",
    });

    await page.reload();
    await page.getByRole("button", { name: "Dana Belum Teridentifikasi" }).click();

    const row = page.getByTestId("suspense-row").filter({ hasText: fmtRp(amount) });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Identifikasi" }).click();

    // Modal reklasifikasi.
    await expect(page.getByText("Reklasifikasi Dana")).toBeVisible();
    await page.getByLabel("Donatur / Sumber Dana *").fill("Budi Santoso (E2E)");
    await page.getByLabel("Kategori Dana *").selectOption("dana_operasional");
    await page.getByRole("button", { name: "Simpan Reklasifikasi" }).click();

    await expect(page.getByText("Dana berhasil diidentifikasi dan direklasifikasi")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("suspense-row").filter({ hasText: fmtRp(amount) })).toHaveCount(0, { timeout: 15_000 });
  });

  test("run bank: buka run, tambah item koran cocok → match → terapkan; item manual bisa dihapus", async ({ page }) => {
    await login(page, "admin");
    await pickViharaVVG(page);
    await page.goto("/rekonsiliasi");

    const token = await getToken(page);
    const banks = await getVvgBanks(page, token);
    const viharaId = (await viharaIdsByCode()).VVG;
    const runs = await getRuns(page, token, viharaId);
    const currentMonth = today().slice(0, 7);

    // Bank yang run bulan berjalannya BELUM completed → tombol UI masih bisa
    // membuka run in_progress (422 → run_id ditangani UI).
    const lockedBankIds = new Set(
      runs.filter((r) => r.period_month === currentMonth && r.status === "completed").map((r) => r.bank_account_id),
    );
    const target = banks.find((b) => !lockedBankIds.has(b.id));

    let seedDate: string;
    let bankAccountId: number;

    if (target) {
      // ── Path utama: lewat tombol "Rekonsiliasi Sekarang" di tab bank ──
      bankAccountId = target.id;
      seedDate = today();
    } else {
      // ── Fallback: semua bank bulan ini completed → pakai run bulan lampau ──
      bankAccountId = banks[0].id;
      seedDate = ""; // ditentukan di loop bawah
    }

    const amount = uniqAmount(3_000_000);
    const desc = uniq("REKON-E2E");

    if (target) {
      await seedPenerimaan(page, token, {
        bankAccountId,
        viharaId,
        date: seedDate,
        category: "dana_operasional",
        amount,
        description: desc,
        sourceName: "Donatur E2E",
      });

      await page.reload();
      await page.getByRole("button", { name: "Rekonsiliasi Bank" }).click();
      const brand = target.bank_name.replace(/^Bank\s+/i, "");
      const card = page.getByTestId("bank-rekon-card").filter({ hasText: brand }).first();
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.getByRole("button", { name: "Rekonsiliasi Sekarang" }).click();
      await page.waitForURL(/\/rekonsiliasi\/\d+$/, { timeout: 15_000 });
    } else {
      // Cari slot bulan lampau yang belum completed (run baru atau in_progress).
      let runId: number | null = null;
      for (let back = 1; back <= 24 && runId == null; back++) {
        const d = new Date();
        d.setDate(15);
        d.setMonth(d.getMonth() - back);
        const ym = d.toLocaleDateString("en-CA").slice(0, 7);
        const res = await page.request.post(`${API}/api/reconciliation`, {
          headers: authHeaders(token),
          data: { bank_account_id: bankAccountId, period_month: ym },
        });
        if (res.ok()) {
          runId = ((await res.json()) as { id: number }).id;
          seedDate = `${ym}-15`;
        } else if (res.status() === 422) {
          const body = (await res.json()) as { run_id?: number };
          const existing = (await getRuns(page, token, viharaId)).find((r) => r.id === body.run_id);
          if (existing && existing.status === "in_progress") {
            runId = existing.id;
            seedDate = `${ym}-15`;
          }
        }
      }
      if (runId == null) throw new Error("Tidak menemukan slot run rekonsiliasi yang bisa dipakai");

      await seedPenerimaan(page, token, {
        bankAccountId,
        viharaId,
        date: seedDate,
        category: "dana_operasional",
        amount,
        description: desc,
        sourceName: "Donatur E2E",
      });
      await page.goto(`/rekonsiliasi/${runId}`);
    }

    // ── Di halaman run: unggah file koran berisi jumlah sama → auto-match ──
    const koranDesc = uniq("KORAN-E2E");
    const file = fileKoran([{ date: seedDate, desc: koranDesc, masuk: amount }]);
    await page.getByLabel("File rekening koran", { exact: true }).setInputFiles(file);
    await expect(page.getByText(/1 baris baru masuk/)).toBeVisible({ timeout: 15_000 });

    // Item koran muncul di tabel cocok tab Uang Masuk (berpasangan dengan penerimaan seed).
    await expect(page.getByTestId("matched-body")).toContainText(koranDesc, { timeout: 15_000 });
    await expect(page.getByText(/\d+ Cocok/).first()).toBeVisible();

    // Terapkan semua match.
    await page.getByRole("button", { name: "Terapkan Semua Match" }).click();
    await expect(page.getByText(/pasangan match diterapkan/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("✓ tersimpan").first()).toBeVisible({ timeout: 15_000 });

    // Unggah ulang file yang sama: baris yang sudah ada dilewati.
    await page.getByLabel("File rekening koran", { exact: true }).setInputFiles(file);
    await expect(page.getByText(/0 baris baru masuk · 1 sudah ada/)).toBeVisible({ timeout: 15_000 });

    // Biaya admin tanpa dokumen → tab Uang Keluar → + Jurnal (6200) → batal.
    const biayaDesc = uniq("BIAYA-E2E");
    const biaya = 6_501 + (Date.now() % 97);
    await page.getByLabel("File rekening koran", { exact: true }).setInputFiles(
      fileKoran([{ date: seedDate, desc: biayaDesc, keluar: biaya }]),
    );
    await expect(page.getByText(/1 baris baru masuk/)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("tab", { name: /Uang Keluar/ }).click();
    const onlyKoran = page.getByTestId("only-koran");
    const baris = onlyKoran.locator("div").filter({ hasText: biayaDesc }).first();
    await expect(baris).toBeVisible({ timeout: 15_000 });
    await baris.getByRole("button", { name: "+ Jurnal" }).click();
    const modal = page.getByTestId("tanda-modal");
    await modal.getByLabel("Organisasi").selectOption(String(viharaId));
    await modal.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByText("Ditandai untuk jurnal penyesuaian")).toBeVisible({ timeout: 15_000 });
    const ditandai = page.getByTestId("ditandai-body");
    await expect(ditandai).toContainText(biayaDesc);
    await ditandai.locator("div").filter({ hasText: biayaDesc }).first().getByRole("button", { name: "Batal" }).click();
    await expect(page.getByText("Penandaan dibatalkan")).toBeVisible({ timeout: 15_000 });
    await expect(onlyKoran).toContainText(biayaDesc, { timeout: 15_000 });
  });
});
