"use client";

export const fieldClass =
  "w-full rounded-xl border border-border bg-white px-4 py-3 text-[15px] text-ink placeholder:text-muted/70 outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 transition disabled:bg-surface-dim";

export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className="block text-[13px] font-bold text-ink mb-1.5">
        {label}
      </label>
      {children}
      {hint && <p className="text-[12px] text-muted mt-1.5">{hint}</p>}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full inline-flex items-center justify-center gap-2 bg-accent hover:bg-accent-deep disabled:opacity-60 text-white px-6 py-3.5 rounded-xl text-[16px] font-black transition-all shadow-[0_6px_20px_rgba(255,107,53,0.3)]"
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}

export function Notice({ kind, children }: { kind: "error" | "info" | "success"; children: React.ReactNode }) {
  const styles = {
    error: "bg-danger/10 text-danger",
    info: "bg-navy/10 text-navy",
    success: "bg-success/15 text-[#1e8449]",
  }[kind];
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-[14px] font-semibold mb-4 ${styles}`}>
      {children}
    </p>
  );
}
