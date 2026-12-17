import {
  InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, forwardRef, useEffect, useRef, useState,
} from "react";

const baseInputClass =
  "w-full rounded-lg border border-km-border-strong bg-km-panel px-2.5 py-1.5 text-[13px] text-km-ink placeholder:text-km-ink-muted";

export function Field({
  label,
  children,
  hint,
  span2 = false,
}: {
  label: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  span2?: boolean;
}) {
  return (
    <label className={`flex flex-col gap-1 ${span2 ? "sm:col-span-2" : ""}`}>
      <span className="text-[11px] font-medium text-km-ink-soft">{label}</span>
      {children}
      {hint && <span className="text-[10px] text-km-ink-muted">{hint}</span>}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = "", ...rest }, ref) {
    return <input ref={ref} className={`${baseInputClass} ${className}`} {...rest} />;
  },
);

const isoKeDmy = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

/** "dd-mm-yyyy" → "yyyy-mm-dd", atau null bila belum lengkap / bukan tanggal yang ada. */
const dmyKeIso = (dmy: string): string | null => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dmy);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
};

/** Ketikan bebas → angka saja, strip disisipkan otomatis: 10122026 → 10-12-2026.
 *  Tempelan format ISO (2026-12-10) ikut dikenali. */
const rapikanKetikan = (raw: string) => {
  if (/^\s*\d{4}-\d{2}-\d{2}\s*$/.test(raw)) return isoKeDmy(raw.trim());
  const dg = raw.replace(/\D/g, "").slice(0, 8);
  return [dg.slice(0, 2), dg.slice(2, 4), dg.slice(4)].filter(Boolean).join("-");
};

/**
 * Input tanggal tampil dd-mm-yyyy (tidak bergantung bahasa browser), dengan tombol
 * kalender. Nilai keluar/masuk tetap "yyyy-mm-dd" (atau "" bila kosong/tidak valid),
 * jadi bisa menggantikan <Input type="date"> apa adanya: onChange(e) → e.target.value.
 *
 * KONVENSI PROYEK: semua input tanggal memakai komponen ini, bukan <input type="date">.
 */
export function TanggalInput({
  value, onChange, min, max, required, disabled, className = "", id, name, "aria-label": ariaLabel,
  "data-testid": testId,
}: {
  value: string | null | undefined;
  onChange: (e: { target: { value: string } }) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  "aria-label"?: string;
  "data-testid"?: string;
}) {
  const [text, setText] = useState(isoKeDmy(value));
  const lastEmitted = useRef<string>(value ?? "");
  const textRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  // Nilai diubah dari luar (reset filter, isi otomatis) → tampilkan ulang.
  useEffect(() => {
    if ((value ?? "") !== lastEmitted.current) {
      lastEmitted.current = value ?? "";
      setText(isoKeDmy(value));
    }
  }, [value]);

  const iso = dmyKeIso(text);
  const pesan =
    text === "" ? (required ? "Isi tanggal (dd-mm-yyyy)." : "")
      : !iso ? "Format tanggal dd-mm-yyyy, mis. 10-12-2026."
      : min && iso < min ? `Tanggal minimal ${isoKeDmy(min)}.`
      : max && iso > max ? `Tanggal maksimal ${isoKeDmy(max)}.`
      : "";
  const salah = text !== "" && pesan !== "";

  useEffect(() => {
    textRef.current?.setCustomValidity(pesan);
  }, [pesan]);

  function emit(next: string) {
    if (next === lastEmitted.current) return;
    lastEmitted.current = next;
    onChange({ target: { value: next } });
  }

  function ketik(raw: string) {
    const t = rapikanKetikan(raw);
    setText(t);
    const v = dmyKeIso(t);
    // Sama seperti <input type="date">: tanggal valid tetap dikirim walau di luar min/max
    // (halaman bisa menampilkan pesan rentang sendiri); di luar batas ditandai merah
    // dan menahan submit form lewat setCustomValidity.
    emit(v ?? "");
  }

  function bukaKalender() {
    const p = pickerRef.current;
    if (!p || disabled) return;
    try {
      p.showPicker();
    } catch {
      p.focus();
      p.click();
    }
  }

  const tokens = className.split(/\s+/).filter(Boolean);
  const lebar = tokens.filter((c) => /^(w-|min-w-|max-w-)/.test(c));
  const lain = tokens.filter((c) => !/^(w-|min-w-|max-w-)/.test(c)).join(" ");

  return (
    <span className={`relative inline-flex ${lebar.length ? lebar.join(" ") : "w-full"}`}>
      <input
        ref={textRef}
        id={id}
        name={name}
        aria-label={ariaLabel}
        data-testid={testId}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd-mm-yyyy"
        size={10}
        value={text}
        required={required}
        disabled={disabled}
        aria-invalid={salah || undefined}
        title={salah ? pesan : undefined}
        onChange={(e) => ketik(e.target.value)}
        className={`${baseInputClass} pr-8 tabular-nums disabled:opacity-50 ${salah ? "border-km-red text-km-red-ink" : ""} ${lain}`}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => { e.preventDefault(); bukaKalender(); }}
        disabled={disabled}
        aria-label="Pilih dari kalender"
        title="Pilih dari kalender"
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-km-ink-muted hover:text-km-ink disabled:opacity-50"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      </button>
      {/* Pemilih kalender bawaan browser, tak terlihat — hanya dibuka lewat tombol. */}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={iso ?? value ?? ""}
        min={min}
        max={max}
        onChange={(e) => {
          setText(isoKeDmy(e.target.value));
          emit(e.target.value);
        }}
        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
      />
    </span>
  );
}

/**
 * Input nominal rupiah — tampil dengan pemisah ribuan id-ID saat diketik
 * (ketik 100000 → terlihat 100.000), nilai keluar tetap number bulat.
 *
 * KONVENSI PROYEK: SEMUA input jumlah uang (Rp) di menu apa pun — termasuk
 * menu baru ke depannya — wajib pakai komponen ini, bukan <Input type="number">.
 */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
    value: number | string | null | undefined;
    onChange: (value: number) => void;
    /** Tampilkan "0" untuk nilai 0 (null/undefined tetap kosong). Default: 0 tampil kosong. */
    showZero?: boolean;
  }
>(function MoneyInput({ value, onChange, className = "", placeholder = "0", showZero = false, ...rest }, ref) {
  const n = typeof value === "string" ? parseFloat(value) : value ?? 0;
  const tampil = !Number.isNaN(n) && (n !== 0 || (showZero && value != null && value !== ""));
  const display = tampil ? Math.round(n).toLocaleString("id-ID") : "";
  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={display}
      onChange={(e) => {
        const raw = e.target.value;
        // Dukung input desimal (id-ID): "." = pemisah ribuan, "," = desimal.
        // Nilai desimal DIBULATKAN ke rupiah terdekat (kebijakan: bulatkan dulu).
        if (raw.includes(",")) {
          const normalized = raw.replace(/\./g, "").replace(",", ".").replace(/[^0-9.]/g, "");
          const f = parseFloat(normalized);
          onChange(Number.isNaN(f) ? 0 : Math.round(f));
        } else {
          const digits = raw.replace(/\D/g, "");
          onChange(digits ? parseInt(digits, 10) : 0);
        }
      }}
      className={`${baseInputClass} tabular-nums ${className}`}
      {...rest}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = "", children, ...rest }, ref) {
    return (
      <select ref={ref} className={`${baseInputClass} ${className}`} {...rest}>
        {children}
      </select>
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className = "", ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        className={`${baseInputClass} min-h-[60px] resize-y ${className}`}
        {...rest}
      />
    );
  },
);

export function FormGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`grid grid-cols-1 gap-2.5 px-4 py-3.5 sm:grid-cols-2 ${className}`}>
      {children}
    </div>
  );
}
