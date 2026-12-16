import { redirect } from "next/navigation";

/**
 * Halaman lama "Donasi KalyanaMitta" kini menjadi tampilan "Per program
 * KalyanaMitta" di Penerimaan Dana Umat. Alamat lama tetap dialihkan,
 * dengan periode (?mode=&year=&month=) dibawa.
 */
export default async function DonasiKmRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams({ tampilan: "km" });
  for (const key of ["mode", "year", "month"]) {
    const v = sp[key];
    if (typeof v === "string" && v) qs.set(key, v);
  }
  redirect(`/dana?${qs.toString()}`);
}
