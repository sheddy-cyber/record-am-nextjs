"use client";

import { useRef, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { useAppSession } from "@/components/app/AppSession";
import { PaymentAccountsSection } from "@/components/app/PaymentAccounts";
import { outboxCounts } from "@/components/app/SyncStatus";
import { showToast } from "@/components/app/Toast";
import { getTimeParts, isValidTimeInput, saveAppSettings, useAppSettings } from "@/lib/client/appSettings";
import { addNotification } from "@/lib/client/notifications";
import { outboxItems, syncOutbox, useOutbox } from "@/lib/data/outbox";
import { setSpeaking, speakingOn } from "@/lib/voice/store";
import { CURRENCY_SYMBOL } from "@/lib/shared/constants";
import Icon from "@/components/ra/Icon";
import { Button, ButtonLink, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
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
      <div className="max-w-[640px] flex flex-col gap-5 xl:max-w-none xl:block xl:columns-2 xl:gap-6 xl:[&>*]:break-inside-avoid xl:[&>*]:mb-6">
        <LogoCard />
        <InfoCard />
        <BranchesCard />
        <PaymentAccountsSection />
        <DailyCloseCard />
        <InventoryCard />
        <VoiceCard />
        <SyncCard />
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
          <img src={logo} alt={`${b.business.name} logo`} className="w-16 h-16 shrink-0 rounded-[16px] object-cover border border-ra-line bg-ra-paper-deep" />
        ) : (
          <span className="w-16 h-16 shrink-0 rounded-[16px] bg-ra-brand-tint text-ra-brand-text text-[22px] font-semibold inline-flex items-center justify-center">
            {b.business.name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold">{logo ? "Custom Logo Active" : "No Logo Uploaded"}</p>
          <p className="text-[12.5px] text-ra-stone mt-0.5 mb-2.5">Displayed on your dashboard, business profile, and printed customer receipts. PNG, JPG or WebP, up to 5 MB.</p>
          <div className="flex flex-wrap gap-2">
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

function Toggle({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 py-3 cursor-pointer">
      <span className="flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        <span className="block text-[12.5px] leading-[17px] text-ra-stone mt-0.5">{description}</span>
      </span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <span
        aria-hidden="true"
        className="mt-0.5 relative w-[46px] h-[28px] shrink-0 rounded-full bg-ra-line-strong transition-colors peer-checked:bg-ra-brand peer-focus-visible:ring-2 peer-focus-visible:ring-ra-brand after:absolute after:top-[3px] after:left-[3px] after:w-[22px] after:h-[22px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-[18px]"
      />
    </label>
  );
}

function SettingsCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
      <h2 className="text-[16px] font-semibold mb-1">{title}</h2>
      {children}
    </section>
  );
}

function BranchesCard() {
  const b = useBusiness();
  const rows = [
    { label: "Active Branch", value: b.branch.name || "-" },
    { label: "Branch Address", value: b.branch.address || "Not set" },
    { label: "Currency", value: `${b.business.currency ?? "NGN"} (${b.business.currency_symbol ?? CURRENCY_SYMBOL})` },
  ];
  return (
    <SettingsCard title="Branches & Locations">
      <dl className="mt-2">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 py-2.5 border-b border-ra-line last:border-0">
            <dt className="text-[13px] text-ra-graphite">{r.label}</dt>
            <dd className="text-[13px] font-medium text-right truncate">{r.value}</dd>
          </div>
        ))}
      </dl>
      {b.role === "owner" ? (
        <ButtonLink href="/app/branches" size="sm" className="mt-3">
          Manage All Branches &amp; Locations
        </ButtonLink>
      ) : (
        <p className="text-[12.5px] text-ra-stone mt-2.5">Your assigned location is managed by your business owner.</p>
      )}
    </SettingsCard>
  );
}

function DailyCloseCard() {
  const b = useBusiness();
  const saved = useAppSettings();
  const [summaryOn, setSummaryOn] = useState(saved.dailySummaryEnabled);
  const [summaryTime, setSummaryTime] = useState(saved.dailySummaryTime);
  const [autoOn, setAutoOn] = useState(saved.autoCloseEnabled);
  const [autoTime, setAutoTime] = useState(saved.autoCloseTime);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    setError(null);
    if (summaryOn && !isValidTimeInput(summaryTime)) return setError("Enter the reminder time as HH:MM in 24-hour format.");
    if (autoOn && !isValidTimeInput(autoTime)) return setError("Enter the auto-close time as HH:MM in 24-hour format.");
    const reminder = getTimeParts(summaryTime, "20:00");
    const auto = getTimeParts(autoTime, "21:00");
    saveAppSettings({ dailySummaryEnabled: summaryOn, dailySummaryTime: reminder.normalized, autoCloseEnabled: autoOn, autoCloseTime: auto.normalized });
    setSummaryTime(reminder.normalized);
    setAutoTime(auto.normalized);
    showToast("Daily close settings saved", autoOn ? `Reminder ${reminder.normalized} - auto-close ${auto.normalized}` : `Reminder ${reminder.normalized}`);
  };

  const test = () => {
    addNotification(b.userId, {
      title: "Daily Summary Ready",
      body: "Time to close your books. Tap to review today's balance.",
      type: "daily_summary",
      href: "/app/balance?close=1",
      data: { type: "daily_summary" },
    });
    showToast("Test reminder sent", "Check your in-app notifications.");
  };

  return (
    <SettingsCard title="Daily Close Automation">
      <Toggle label="Daily Summary Reminder" description="Get notified every evening to close your books." value={summaryOn} onChange={setSummaryOn} />
      {summaryOn && (
        <>
          <Field id="dst" label="Reminder Time" hint="Use 24-hour time, for example 20:00." className="mb-2">
            <input id="dst" type="time" value={summaryTime} onChange={(e) => setSummaryTime(e.target.value)} className={`${inputClass} ra-num`} />
          </Field>
          <button type="button" onClick={test} className="mb-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-ra-brand-tint text-[12px] font-medium text-ra-brand-text hover:opacity-80">
            <Icon name="bell" size={13} />
            Send Test Reminder
          </button>
        </>
      )}
      <Toggle
        label="Auto Close And Balance"
        description="Automatically close the day using expected cash if you forget. You can reopen it later to adjust."
        value={autoOn}
        onChange={setAutoOn}
      />
      {autoOn && (
        <Field id="act" label="Auto Close Time" hint="Runs while the app is open, and catches up the next time the app is opened." className="mb-3">
          <input id="act" type="time" value={autoTime} onChange={(e) => setAutoTime(e.target.value)} className={`${inputClass} ra-num`} />
        </Field>
      )}
      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
      <Button variant="accent" full onClick={save} className="mt-2">
        Save Daily Close Settings
      </Button>
      <p className="text-[12px] text-ra-stone mt-2">These settings are kept on this device, as on each phone.</p>
    </SettingsCard>
  );
}

function InventoryCard() {
  const saved = useAppSettings();
  const [on, setOn] = useState(saved.inventoryPurchaseSyncEnabled);
  return (
    <SettingsCard title="Inventory & Purchase Settings">
      <Toggle
        label="Keep stock and purchases in step"
        description="Adding stock also records it as a purchase, and recording, editing or deleting a purchase changes stock to match. Turn this off to keep them separate."
        value={on}
        onChange={setOn}
      />
      <Button
        variant="accent"
        full
        className="mt-2"
        onClick={() => {
          saveAppSettings({ inventoryPurchaseSyncEnabled: on });
          showToast("Inventory settings saved", on ? "Stock and purchases stay in step" : "Stock and purchases are kept separate");
        }}
      >
        Save Inventory Settings
      </Button>
    </SettingsCard>
  );
}

function VoiceCard() {
  const saved = useAppSettings();
  const [enabled, setEnabled] = useState(saved.voiceAssistantEnabled);
  const [speak, setSpeak] = useState(saved.voiceTtsEnabled && speakingOn());
  return (
    <SettingsCard title="Voice Control">
      <Toggle label="Enable Voice Assistant" description="Show voice control button to record sales, stock, debt, and expenses by voice. On a computer, press V on any screen to start." value={enabled} onChange={setEnabled} />
      <Toggle label="Spoken Voice Confirmation" description="Hear questions and confirmations spoken out loud." value={speak} onChange={setSpeak} />
      <Button
        variant="accent"
        full
        className="mt-2"
        onClick={() => {
          saveAppSettings({ voiceAssistantEnabled: enabled, voiceTtsEnabled: speak });
          setSpeaking(speak);
          showToast("Voice settings saved", "Voice control preferences have been updated.");
        }}
      >
        Save Voice Settings
      </Button>
    </SettingsCard>
  );
}

function SyncCard() {
  const b = useBusiness();
  const { online } = useAppSession();
  const outbox = useOutbox();
  const { waiting, failed } = outboxCounts(outbox.items);
  const pending = waiting + failed;
  return (
    <SettingsCard title="Sync Status">
      <div className="flex items-center gap-3 py-3 border-b border-ra-line">
        <Icon name={online ? "wifi" : "wifi-off"} size={20} className={online ? "text-ra-green" : "text-ra-red"} />
        <div>
          <p className="text-[14px] font-medium">{online ? "Online" : "Offline"}</p>
          <p className="text-[12px] text-ra-stone">{online ? "Connected to server" : "Using local data"}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 py-3">
        <Icon name={pending === 0 ? "check-circle" : "upload-cloud"} size={20} className={pending === 0 ? "text-ra-green" : "text-ra-amber"} />
        <div className="flex-1">
          <p className="text-[14px] font-medium">{pending === 0 ? "All synced" : `${pending} pending`}</p>
          <p className="text-[12px] text-ra-stone">{pending === 0 ? "No changes to sync" : failed > 0 ? `${failed} need attention under Sync` : "Changes queued for sync"}</p>
        </div>
        {pending > 0 && (
          <ButtonLink href="/app/sync" size="sm" variant="secondary">
            Open Sync
          </ButtonLink>
        )}
      </div>
      {waiting > 0 && online && (
        <Button
          full
          loading={outbox.syncing}
          onClick={async () => {
            await syncOutbox(b.userId);
            const left = outboxCounts(outboxItems()).waiting;
            showToast("Sync completed", left === 0 ? "All changes synced" : `${left} changes still pending`);
          }}
        >
          Sync Now
        </Button>
      )}
    </SettingsCard>
  );
}
