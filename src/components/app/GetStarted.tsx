"use client";

import { useState } from "react";
import BrandMark from "@/components/ra/BrandMark";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import SignOutButton from "@/components/auth/SignOutButton";
import { dbMessage } from "@/lib/client/db";
import { buildBusinessCreate, submitBatch } from "@/lib/data/save";
import { BUSINESS_TYPES } from "@/lib/shared/constants";

/**
 * For a signed-in account that isn't on a team yet: set up a business (the
 * phone's three-step onboarding) or join one with the Business ID the owner
 * shared (the phone's join screen).
 */
export default function GetStarted({ userId, onDone }: { userId: string; onDone: () => Promise<void> | void }) {
  const [mode, setMode] = useState<"choose" | "create" | "join">("choose");
  return (
    <div className="min-h-[80dvh] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-[560px]">
        <div className="flex items-center gap-3 mb-8">
          <BrandMark size={34} />
          <span className="text-[17px] font-semibold tracking-[-0.3px]">Record Am</span>
        </div>
        {mode === "choose" && <Choose onPick={setMode} />}
        {mode === "create" && <CreateBusiness userId={userId} onBack={() => setMode("choose")} onDone={onDone} />}
        {mode === "join" && <JoinTeam onBack={() => setMode("choose")} onJoined={onDone} />}
        <div className="mt-10 text-center">
          <SignOutButton className="text-[14px] font-medium text-ra-stone hover:text-ra-ink" />
        </div>
      </div>
    </div>
  );
}

function Choose({ onPick }: { onPick: (m: "create" | "join") => void }) {
  const option = (m: "create" | "join", icon: IconName, title: string, body: string) => (
    <button type="button" onClick={() => onPick(m)} className="w-full text-left rounded-[20px] bg-ra-card border border-ra-line p-5 flex items-start gap-4 hover:border-ra-line-strong hover:bg-ra-wash transition-colors">
      <span className="w-12 h-12 rounded-[14px] bg-ra-brand-tint text-ra-brand-text inline-flex items-center justify-center shrink-0">
        <Icon name={icon} size={24} />
      </span>
      <span className="flex-1">
        <span className="block text-[17px] font-semibold">{title}</span>
        <span className="block text-[14px] text-ra-graphite mt-1">{body}</span>
      </span>
      <Icon name="chevron-right" size={20} className="text-ra-pebble mt-3" />
    </button>
  );
  return (
    <>
      <h1 className="text-[30px] leading-[36px] font-semibold tracking-[-0.9px]">Let&apos;s get you set up</h1>
      <p className="text-[16px] text-ra-graphite mt-2 mb-7">This account isn&apos;t part of a business yet.</p>
      <div className="flex flex-col gap-3">
        {option("create", "home", "Set up my business", "You own or run the shop. Add your business and start recording sales and stock.")}
        {option("join", "users", "Join my team", "You work in a shop that already uses Record Am. Use the Business ID the owner shared with you.")}
      </div>
    </>
  );
}

const STEPS = ["Business", "Location", "Ready"];

function CreateBusiness({ userId, onBack, onDone }: { userId: string; onBack: () => void; onDone: () => Promise<void> | void }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [type, setType] = useState("provisions");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titles = ["Tell us about your business", "Where do you trade?", "You're ready"];
  const subtitles = ["Your business name appears on receipts and reports.", "Optional. You can add or change this later in Business settings.", "Here is what we'll set up. You can change any of it later."];

  const next = () => {
    setError(null);
    if (step === 0 && !name.trim()) return setError("Business name is required.");
    setStep((s) => s + 1);
  };
  const finish = async () => {
    setError(null);
    if (!navigator.onLine) return setError("You're offline. Connect to the internet to set up your business.");
    setBusy(true);
    try {
      const batch = buildBusinessCreate({ name, type, phone, address });
      const state = await submitBatch(batch, { userId, businessId: batch.businessId, branchId: batch.branchId });
      if (state === "queued") {
        setError("Your connection dropped. Your business will be set up as soon as you're back online.");
        setBusy(false);
        return;
      }
      await onDone();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "Your business couldn't be set up. Try again."));
      setBusy(false);
    }
  };

  const summary: { icon: IconName; label: string; value: string }[] = [
    { icon: "home", label: "Business", value: name.trim() },
    { icon: "box", label: "Type", value: BUSINESS_TYPES.find((t) => t.value === type)?.label ?? type },
    { icon: "cash", label: "Currency", value: "Nigerian Naira (₦)" },
    { icon: "map-pin", label: "First branch", value: "Main branch" },
  ];

  return (
    <>
      <button type="button" onClick={step > 0 ? () => setStep((s) => s - 1) : onBack} className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ra-graphite hover:text-ra-ink mb-5">
        <Icon name="arrow-left" size={18} /> Back
      </button>
      <div className="flex gap-1.5 mb-4" aria-hidden>
        {STEPS.map((s, i) => (
          <span key={s} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-ra-brand" : "bg-ra-line"}`} />
        ))}
      </div>
      <p className="text-[13px] font-medium text-ra-stone">
        Step {step + 1} of {STEPS.length}
      </p>
      <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.8px] mt-1">{titles[step]}</h1>
      <p className="text-[15px] text-ra-graphite mt-1.5 mb-6">{subtitles[step]}</p>

      <div className="flex flex-col gap-4">
        {step === 0 && (
          <>
            <Field id="gsn" label="Business name" required className="mb-0">
              <TextInput id="gsn" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mama Emeka Stores" maxLength={100} autoFocus />
            </Field>
            <Field id="gst" label="What do you sell?" className="mb-0">
              <select id="gst" value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
                {BUSINESS_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="gsp" label="Business phone (optional)" className="mb-0">
              <TextInput id="gsp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0801 234 5678" maxLength={20} />
            </Field>
          </>
        )}
        {step === 1 && (
          <Field id="gsa" label="Address" className="mb-0">
            <textarea id="gsa" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. 12 Adeola Street, Lagos" rows={3} maxLength={200} className={`${inputClass} py-3 min-h-[96px]`} autoFocus />
          </Field>
        )}
        {step === 2 && (
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            {summary.map((s) => (
              <li key={s.label} className="flex items-center gap-3 px-4 py-3 border-b border-ra-line-soft last:border-0">
                <span className="w-9 h-9 rounded-[11px] bg-ra-paper-deep inline-flex items-center justify-center">
                  <Icon name={s.icon} size={18} />
                </span>
                <span className="flex-1 text-[14px] text-ra-stone">{s.label}</span>
                <span className="text-[15px] font-medium text-right">{s.value}</span>
              </li>
            ))}
          </ul>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        {step < 2 ? (
          <Button size="lg" full onClick={next}>
            Continue
          </Button>
        ) : (
          <Button size="lg" full loading={busy} onClick={finish}>
            Start using Record Am
          </Button>
        )}
      </div>
    </>
  );
}

/** Join with a Business ID. Used here and on the access page. */
export function JoinTeam({ onBack, onJoined, embedded }: { onBack?: () => void; onJoined: (result: JoinResult) => Promise<void> | void; embedded?: boolean }) {
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!id.trim()) return setError("Paste the Business ID your manager shared with you.");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId: id.trim() }) });
      const body = (await res.json().catch(() => ({}))) as JoinResult & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Check the Business ID and try again.");
      await onJoined(body);
    } catch (err) {
      setError(navigator.onLine ? (err as Error).message : "You're offline. Connect to the internet to join your team.");
      setBusy(false);
    }
  };
  return (
    <>
      {onBack && (
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ra-graphite hover:text-ra-ink mb-5">
          <Icon name="arrow-left" size={18} /> Back
        </button>
      )}
      {!embedded && (
        <>
          <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.8px]">Join your team</h1>
          <p className="text-[15px] text-ra-graphite mt-1.5 mb-6">Ask the business owner for their Business ID. They&apos;ll find it under More → Team, in the app or on the web.</p>
        </>
      )}
      <form onSubmit={join} className="flex flex-col gap-4">
        <Field id="jid" label="Business ID" className="mb-0">
          <TextInput id="jid" value={id} onChange={(e) => setId(e.target.value)} placeholder="Paste the ID here" autoComplete="off" spellCheck={false} className="font-mono" autoFocus={!embedded} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy} variant={embedded ? "secondary" : "primary"}>
          Join team
        </Button>
      </form>
    </>
  );
}

export interface JoinResult {
  businessName: string;
  staffId: string | null;
  role: string;
  /** Where to go next: "/app" when the web app is open to this account now. */
  next: string | null;
}
