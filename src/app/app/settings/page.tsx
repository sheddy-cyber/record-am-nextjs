"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import Icon from "@/components/ra/Icon";
import { Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { parseAmount } from "@/lib/format";
import { buildBusinessUpdate, submitBatch } from "@/lib/data/save";
import { BUSINESS_TYPES } from "@/lib/shared/constants";

/** The phone's Business Settings (owners and managers): logo and business information. */
export default function SettingsPage() {
  const b = useBusiness();
  const canManage = b.role === "owner" || b.role === "manager";
  if (!canManage)
    return (
      <>
        <PageHeader title="Business settings" />
        <Notice tone="info">Only the owner or a manager can change business settings.</Notice>
      </>
    );
  return (
    <>
      <PageHeader title="Business settings" subtitle={`${b.business.name} · ${b.branch.name}`} />
      <div className="max-w-[640px] flex flex-col gap-5">
        <LogoCard />
        <InfoCard />
        {b.role === "owner" && (
          <Link href="/app/branches" className="rounded-[18px] bg-ra-card border border-ra-line p-4 flex items-center gap-3 hover:bg-ra-wash">
            <span className="w-10 h-10 rounded-[12px] bg-ra-paper-deep inline-flex items-center justify-center">
              <Icon name="home" size={20} />
            </span>
            <span className="flex-1">
              <span className="block text-[15.5px] font-medium">Branches and locations</span>
              <span className="block text-[13px] text-ra-stone">
                {b.branches.length} {b.branches.length === 1 ? "branch" : "branches"} · working in {b.branch.name}
              </span>
            </span>
            <Icon name="chevron-right" size={18} className="text-ra-pebble" />
          </Link>
        )}
        <p className="text-[13px] text-ra-stone">
          Daily reminders, automatic day close and the voice assistant are set on each phone, in the app&apos;s Business Settings.
        </p>
      </div>
    </>
  );
}

function LogoCard() {
  const b = useBusiness();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"up" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const logo = b.business.logo_url;

  const upload = async (file: File) => {
    setError(null);
    if (file.size > 5 * 1024 * 1024) return setError("Please choose an image smaller than 5 MB.");
    setBusy("up");
    try {
      const form = new FormData();
      form.set("businessId", b.business.id);
      form.set("file", file);
      const res = await fetch("/api/business/logo", { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "The logo couldn't be uploaded.");
      await b.reloadContext();
    } catch (err) {
      setError(err instanceof Error && navigator.onLine ? err.message : "You're offline. Connect to the internet to change the logo.");
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy("remove");
    setError(null);
    try {
      const res = await fetch(`/api/business/logo?businessId=${b.business.id}`, { method: "DELETE" });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "The logo couldn't be removed.");
      await b.reloadContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The logo couldn't be removed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
      <h2 className="text-[16px] font-semibold mb-3">Business logo</h2>
      <div className="flex items-center gap-4">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={`${b.business.name} logo`} className="w-16 h-16 rounded-[16px] object-cover border border-ra-line bg-ra-paper-deep" />
        ) : (
          <span className="w-16 h-16 rounded-[16px] bg-ra-brand-tint text-ra-brand-text text-[22px] font-semibold inline-flex items-center justify-center">
            {b.business.name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="flex-1">
          <p className="text-[13.5px] text-ra-stone mb-2">Shown on receipts and statements. PNG, JPG or WebP, up to 5 MB.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon="upload-cloud" loading={busy === "up"} onClick={() => input.current?.click()}>
              {logo ? "Change logo" : "Upload logo"}
            </Button>
            {logo && (
              <Button size="sm" variant="danger-soft" loading={busy === "remove"} onClick={remove}>
                Remove
              </Button>
            )}
          </div>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </section>
  );
}

function InfoCard() {
  const b = useBusiness();
  const biz = b.business;
  const [name, setName] = useState(biz.name);
  const [type, setType] = useState<string>(biz.type ?? "other");
  const [phone, setPhone] = useState(biz.phone ?? "");
  const [address, setAddress] = useState(biz.address ?? "");
  const [tax, setTax] = useState(String(biz.tax_rate ?? 0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!name.trim()) return setMessage({ tone: "danger", text: "Business name is required." });
    setBusy(true);
    try {
      const state = await submitBatch(buildBusinessUpdate({ id: biz.id, name, type, phone, address, taxRate: parseAmount(tax) }), {
        userId: b.userId,
        businessId: biz.id,
        branchId: b.branch.id,
      });
      if (state === "synced") await b.reloadContext();
      setMessage({ tone: "success", text: state === "synced" ? "Business settings saved." : "Saved on this device. It will sync when you're back online." });
    } catch (err) {
      setMessage({ tone: "danger", text: dbMessage(err as { message?: string }, "The settings couldn't be saved. Try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5 flex flex-col gap-4">
      <h2 className="text-[16px] font-semibold">Business information</h2>
      <Field id="bzn" label="Business name" required className="mb-0">
        <TextInput id="bzn" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </Field>
      <Field id="bzt" label="Business type" className="mb-0">
        <select id="bzt" value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
          {BUSINESS_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="bzp" label="Business phone" className="mb-0">
          <TextInput id="bzp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0801 234 5678" maxLength={20} />
        </Field>
        <Field id="bzx" label="Tax rate (%)" className="mb-0">
          <input id="bzx" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} />
        </Field>
      </div>
      <Field id="bza" label="Business address" className="mb-0">
        <TextInput id="bza" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Shop, street and area" maxLength={200} />
      </Field>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <Button type="submit" size="lg" full loading={busy}>
        Save business info
      </Button>
    </form>
  );
}
