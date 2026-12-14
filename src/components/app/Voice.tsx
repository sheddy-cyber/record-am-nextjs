"use client";
// Voice on the web (the phone's components/voice): say or type what happened
// → answer a question if one is needed → check and edit the cards → Save.

import Link from "next/link";
import { useAppSettings } from "@/lib/client/appSettings";
import { useCallback, useEffect, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, Notice, Spinner } from "@/components/ra/ui";
import { fetchCustomers, fetchOpenDebts, fetchSuppliers } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";
import { EXPENSE_CATEGORIES } from "@/lib/shared/constants";
import type { Customer } from "@/lib/shared/types";
import { draftProblems, reallocatePayment, recalcSale } from "@/lib/voice/drafts";
import { canRecord, canSpeak } from "@/lib/voice/recorder";
import { setSpeaking, setVoiceData, UNDO_SECONDS, useVoice, voice } from "@/lib/voice/store";
import type { StockLine, VoiceDraft, VoicePayMethod } from "@/lib/voice/types";

const EXAMPLES = [
  "I don sell two bags of rice, 85k each",
  "Ada bought 3 Coke, she paid by transfer",
  "Add 20 cartons of Indomie, I buy am 7,500 each",
  "Mama Tunde dey owe me 5k",
  "John don pay 2k out of wetin e owe",
  "I spend 3,000 on fuel",
];

const ERROR_TITLES: Record<string, string> = {
  offline: "No connection",
  busy: "Voice is busy",
  timeout: "Slow connection",
  no_speech: "I didn't catch that",
  service: "Voice had a problem",
  signed_out: "Sign in again",
  too_long: "Too long",
  mic_denied: "Microphone needed",
  mic_blocked: "Microphone is off",
  unsupported: "I can't record that",
};

/** The button that opens voice (Home). */
export function VoiceButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const enabled = useAppSettings().voiceAssistantEnabled;
  const close = useCallback(() => {
    voice.close();
    setOpen(false);
  }, []);
  if (!enabled && !open) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          voice.open();
        }}
        className={`inline-flex items-center gap-2 h-11 pl-3.5 pr-4 rounded-full bg-ra-brand text-white text-[15px] font-semibold hover:bg-ra-brand-deep active:scale-[0.97] transition-[transform,background-color] ${className}`}
      >
        <Icon name="mic" size={19} />
        Say it
      </button>
      {open && <VoiceSheet onClose={close} />}
    </>
  );
}

function VoiceSheet({ onClose }: { onClose: () => void }) {
  const b = useBusiness();
  const customers = useLoader(`customers:${b.business.id}`, () => fetchCustomers(b.business.id));
  const debts = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  const suppliers = useLoader(b.canManageStock ? `suppliers:${b.business.id}` : null, () => fetchSuppliers(b.business.id));
  setVoiceData({
    businessId: b.business.id,
    branchId: b.branch.id,
    userId: b.userId,
    canManageStock: b.canManageStock,
    products: b.products,
    customers: customers.data ?? [],
    debts: debts.data ?? [],
    suppliers: suppliers.data ?? [],
  });

  const s = useVoice();
  const [typing, setTyping] = useState(() => !canRecord());
  const [text, setText] = useState("");
  const [example] = useState(() => EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]);
  const close = onClose;

  const listening = s.stage === "listening";
  const thinking = s.stage === "processing";
  const reviewing = s.stage === "review" || s.stage === "saving";
  const asking = s.stage === "question";
  const blocked = s.drafts.some((d) => !d.saved && draftProblems(d.draft).length > 0);

  const header = (() => {
    if (listening)
      return { title: s.question ? "Your answer" : "Listening", subtitle: s.question ? s.question.text : s.heardSpeech ? "Pause when you're done." : "Say what happened, in your own words." };
    if (thinking) return { title: "One moment", subtitle: "Working out what to record" };
    if (asking) return { title: "One question", subtitle: undefined };
    if (reviewing) return { title: "Check, then save", subtitle: "Nothing is recorded until you click Save." };
    if (s.stage === "saved") return { title: s.undone ? "Undone" : "Saved", subtitle: undefined };
    if (s.stage === "error" && s.error) return { title: s.error.kind === "save" ? "Not saved" : ERROR_TITLES[s.error.kind] ?? "Let's try that again", subtitle: undefined };
    return { title: "Voice", subtitle: "Click the mic and speak, or type." };
  })();

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    setTyping(!canRecord());
    void voice.submitText(t);
  };

  return (
    <Sheet title={header.title} onClose={close}>
      <div className="flex flex-col gap-4 -mt-3">
        {header.subtitle && <p className="text-[15px] leading-[21px] text-ra-graphite">{header.subtitle}</p>}

        {(listening || thinking) && !typing && (
          <div className="flex flex-col items-center gap-4 pt-3 pb-1 min-h-[150px] justify-center">
            <Level level={s.level} thinking={thinking} />
            {thinking && s.transcript ? (
              <p className="text-[16px] leading-[23px] text-center text-ra-ink">&ldquo;{s.transcript}&rdquo;</p>
            ) : listening && !s.heardSpeech && !s.question ? (
              <p className="text-[14px] text-ra-stone text-center">For example: &ldquo;{example}&rdquo;</p>
            ) : listening ? (
              <p className="text-[14px] text-ra-stone ra-num">0:{String(s.seconds).padStart(2, "0")}</p>
            ) : null}
          </div>
        )}

        {(asking || reviewing || s.stage === "error") && s.transcript && (
          <button
            type="button"
            onClick={() => {
              setText(s.transcript);
              setTyping(true);
              voice.pauseForTyping();
            }}
            className="flex items-start gap-2.5 text-left rounded-[14px] bg-ra-paper-deep px-3.5 py-3 hover:opacity-80"
            aria-label="Edit what was heard"
          >
            <span className="text-[12px] font-semibold uppercase tracking-[0.4px] text-ra-stone mt-0.5">Heard</span>
            <span className="flex-1 text-[15px] leading-[21px] line-clamp-3">&ldquo;{s.transcript}&rdquo;</span>
            <Icon name="edit" size={15} className="text-ra-stone mt-0.5" />
          </button>
        )}

        {asking && s.question && (
          <div className="flex flex-col gap-3">
            <p className="text-[18px] leading-[25px] font-semibold tracking-[-0.2px]">{s.question.text}</p>
            {s.question.options?.length ? (
              <div className="flex flex-col gap-2">
                {s.question.options.map((o) => (
                  <button
                    key={`${o.key}-${o.value}`}
                    type="button"
                    onClick={() => voice.choose(o)}
                    className="flex items-center justify-between gap-3 rounded-[14px] border border-ra-line px-4 py-3 text-left text-[15px] font-medium hover:border-ra-line-strong"
                  >
                    {o.label}
                    <Icon name="chevron-right" size={16} className="text-ra-stone" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-ra-stone">Click the mic to answer, or type it.</p>
            )}
          </div>
        )}

        {reviewing && (
          <div className="flex flex-col gap-3">
            {s.error?.kind === "save" && <Notice tone="danger">{s.error.message}</Notice>}
            {s.drafts.map((entry, i) => (
              <DraftCard
                key={entry.key}
                draft={entry.draft}
                saved={entry.saved}
                showCosts={b.includeCosts}
                customers={customers.data ?? []}
                onChange={(d) => voice.updateDraft(i, d)}
                onRemove={() => voice.removeDraft(i)}
              />
            ))}
          </div>
        )}

        {s.stage === "saved" &&
          (s.undone ? (
            <div className="flex flex-col items-center gap-2.5 py-3 text-center">
              <span className="w-14 h-14 rounded-full bg-ra-paper-deep text-ra-graphite inline-flex items-center justify-center mb-1">
                <Icon name="refresh" size={26} />
              </span>
              <p className="text-[15px] font-medium">Nothing from that command is recorded.</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5 py-3 text-center">
              <span className="w-14 h-14 rounded-full bg-ra-green-tint text-ra-green-text inline-flex items-center justify-center mb-1">
                <Icon name="check" size={28} />
              </span>
              {s.saved.map((r) => (
                <p key={r.key} className="text-[15px] font-medium">
                  {r.summary}
                </p>
              ))}
              {s.saved.some((r) => r.queued) && <p className="text-[14px] text-ra-stone">Saved on this device. It will be sent when you&apos;re back online.</p>}
              {s.error?.kind === "undo" ? (
                <Notice tone="danger" className="text-left w-full">
                  {s.error.message} {s.error.suggestion}
                </Notice>
              ) : (
                <p className="text-[13px] text-ra-stone">Changed your mind? Undo it now, or later from its own screen.</p>
              )}
            </div>
          ))}

        {s.stage === "error" && s.error && s.error.kind !== "save" && (
          <div className="flex flex-col gap-3">
            <p className="text-[16px] font-semibold text-ra-red-text">{s.error.message}</p>
            {s.error.suggestion && <p className="text-[15px] leading-[21px] text-ra-graphite">{s.error.suggestion}</p>}
            {(s.error.kind === "unsupported" || s.error.kind === "no_speech") && (
              <div className="flex flex-col gap-1.5 mt-1">
                <p className="text-[13px] font-semibold text-ra-stone">Things you can say</p>
                {EXAMPLES.slice(0, 5).map((ex) => (
                  <button key={ex} type="button" onClick={() => void voice.submitText(ex)} className="text-left text-[15px] text-ra-brand-text hover:opacity-70 py-1">
                    &ldquo;{ex}&rdquo;
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {typing && !reviewing && s.stage !== "saved" && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={asking ? "Type your answer" : "e.g. Sold 3 Milo to Ada, transfer"}
              rows={2}
              autoFocus
              disabled={thinking}
              aria-label={asking ? "Your answer" : "What happened"}
              className="flex-1 min-h-[52px] max-h-40 resize-y rounded-[14px] border border-ra-line bg-ra-card px-3.5 py-3 text-[16px] leading-[22px] outline-none focus:border-ra-ink"
            />
            <button
              type="submit"
              disabled={!text.trim() || thinking}
              aria-label="Send"
              className="w-12 h-12 rounded-full bg-ra-ink text-ra-on-ink inline-flex items-center justify-center disabled:opacity-35"
            >
              <Icon name="arrow-up" size={19} />
            </button>
          </form>
        )}

        {/* Controls */}
        {reviewing ? (
          <div className="flex gap-2.5 pt-1">
            <Button variant="secondary" size="lg" className="flex-1" disabled={s.stage === "saving"} onClick={() => voice.startOver()}>
              Start over
            </Button>
            <Button size="lg" className="flex-[1.25]" disabled={blocked || !s.drafts.some((d) => !d.saved)} loading={s.stage === "saving"} onClick={() => void voice.saveAll()}>
              {s.drafts.filter((d) => !d.saved).length > 1 ? `Save ${s.drafts.filter((d) => !d.saved).length}` : "Save"}
            </Button>
          </div>
        ) : s.stage === "saved" ? (
          <div className="flex gap-2.5 pt-1">
            {!s.undone && s.saved.length > 0 ? (
              <UndoButton undoing={s.undoing} />
            ) : (
              <Button variant="secondary" size="lg" className="flex-1" onClick={() => voice.open()}>
                Say another
              </Button>
            )}
            <Button size="lg" className="flex-[1.25]" onClick={close}>
              Done
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-6 pt-2">
            {canRecord() ? (
              <button
                type="button"
                onClick={() => {
                  if (listening) voice.pauseForTyping();
                  setTyping((v) => !v);
                }}
                aria-label={typing ? "Use voice" : "Type instead"}
                className="w-12 h-12 rounded-full border border-ra-line inline-flex items-center justify-center hover:border-ra-line-strong"
              >
                <Icon name={typing ? "mic" : "keyboard"} size={20} />
              </button>
            ) : (
              <span className="w-12" />
            )}
            {canRecord() && (
              <button
                type="button"
                disabled={thinking}
                onClick={() => {
                  if (listening) void voice.stopListening();
                  else {
                    setTyping(false);
                    void voice.startListening();
                  }
                }}
                aria-label={listening ? "Finish speaking" : asking ? "Answer by voice" : "Start speaking"}
                className={`w-[68px] h-[68px] rounded-full inline-flex items-center justify-center transition-[transform,background-color] active:scale-[0.94] ${
                  thinking ? "bg-ra-paper-deep text-ra-stone" : listening ? "bg-ra-brand text-white" : "bg-ra-ink text-ra-on-ink"
                }`}
              >
                {thinking ? <Spinner size={22} /> : listening ? <span className="w-5 h-5 rounded-[5px] bg-current" /> : <Icon name="mic" size={26} />}
              </button>
            )}
            {s.stage === "error" && s.canRetry ? (
              <button
                type="button"
                onClick={() => void voice.retry()}
                aria-label="Try again"
                className="w-12 h-12 rounded-full border border-ra-line inline-flex items-center justify-center hover:border-ra-line-strong"
              >
                <Icon name="refresh" size={20} />
              </button>
            ) : (
              <span className="w-12" />
            )}
          </div>
        )}
        {s.stage === "saved" || reviewing ? null : (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12.5px] text-ra-stone -mt-1">
            <span>
              Prefer the forms?{" "}
              <Link href="/app/sales/new" onClick={close} className="font-medium text-ra-brand-text hover:opacity-70">
                Record a sale
              </Link>
            </span>
            {canSpeak() && (
              <button
                type="button"
                role="switch"
                aria-checked={s.speakOn}
                onClick={() => setSpeaking(!s.speakOn)}
                className="inline-flex items-center gap-1.5 font-medium hover:text-ra-ink"
              >
                <span className={`relative w-7 h-4 rounded-full transition-colors ${s.speakOn ? "bg-ra-brand" : "bg-ra-line-strong"}`}>
                  <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-[left] ${s.speakOn ? "left-[14px]" : "left-0.5"}`} />
                </span>
                Read questions aloud
              </button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Undo for a few seconds after saving, then "Say another" (the phone's Undo · 10). */
function UndoButton({ undoing }: { undoing: boolean }) {
  const [left, setLeft] = useState(UNDO_SECONDS);
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  if (left === 0 && !undoing)
    return (
      <Button variant="secondary" size="lg" className="flex-1" onClick={() => voice.open()}>
        Say another
      </Button>
    );
  return (
    <Button variant="secondary" size="lg" className="flex-1" loading={undoing} onClick={() => void voice.undo()}>
      Undo · {left}
    </Button>
  );
}

/** Loudness while listening; a slow pulse while working it out. */
function Level({ level, thinking }: { level: number; thinking: boolean }) {
  return (
    <div className="relative w-28 h-28 flex items-center justify-center" aria-hidden="true">
      <span
        className={`absolute inset-0 rounded-full bg-ra-brand-tint ${thinking ? "animate-pulse" : ""}`}
        style={{ transform: `scale(${thinking ? 0.85 : 0.6 + level * 0.4})`, transition: "transform 90ms linear" }}
      />
      <span className="relative w-14 h-14 rounded-full bg-ra-brand text-white inline-flex items-center justify-center">
        <Icon name="mic" size={24} />
      </span>
    </div>
  );
}

// ── Draft card ───────────────────────────────────────────────────────────────

const money = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const KIND_TITLE: Record<VoiceDraft["kind"], string> = {
  sale: "Sale",
  add_stock: "Add stock",
  new_debt: "Debt",
  debt_payment: "Debt payment",
  expense: "Expense",
};
const METHODS: { value: VoicePayMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "transfer", label: "Transfer" },
  { value: "pos", label: "POS" },
];

function formatDay(day?: string) {
  if (!day) return null;
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" });
}

const boxClass = "h-10 rounded-[11px] border border-ra-line bg-ra-card px-2.5 text-[15px] outline-none focus:border-ra-ink";

/** A number box that keeps what is being typed and reports a number when done. */
function NumberBox({ value, onCommit, width = 96, label }: { value: number; onCommit: (n: number) => void; width?: number; label: string }) {
  const [text, setText] = useState(String(value));
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setText(String(value));
  }
  const commit = () => {
    const cleaned = text.replace(/[^0-9.]/g, "");
    const n = Number(cleaned);
    if (cleaned && Number.isFinite(n)) {
      if (n !== value) onCommit(n);
    } else setText(String(value));
  };
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      onFocus={(e) => e.target.select()}
      style={{ width }}
      className={`${boxClass} text-right ra-num`}
    />
  );
}

function TextBox({ value, onCommit, placeholder, label }: { value: string; onCommit: (s: string) => void; placeholder?: string; label: string }) {
  const [text, setText] = useState(value);
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setText(value);
  }
  const commit = () => text.trim() !== value && onCommit(text.trim());
  return (
    <input
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      placeholder={placeholder}
      className={`${boxClass} w-44`}
    />
  );
}

function Chips<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value?: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-9 px-3 rounded-full text-[14px] font-medium border transition-colors ${
            o.value === value ? "bg-ra-ink text-ra-on-ink border-ra-ink" : "bg-ra-card border-ra-line text-ra-ink hover:border-ra-line-strong"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Row = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string | null }) => (
  <div className="flex items-center justify-between gap-3 py-1">
    <div className="min-w-0">
      <p className="text-[14px] font-medium text-ra-graphite">{label}</p>
      {hint ? <p className="text-[12.5px] text-ra-stone">{hint}</p> : null}
    </div>
    {children}
  </div>
);

const Meta = ({ children }: { children: React.ReactNode }) => <p className="text-[13px] text-ra-stone">{children}</p>;

function DraftCard({
  draft,
  onChange,
  onRemove,
  showCosts,
  saved,
  customers,
}: {
  draft: VoiceDraft;
  onChange: (d: VoiceDraft) => void;
  onRemove: () => void;
  showCosts: boolean;
  saved?: boolean;
  customers: Customer[];
}) {
  const problems = draftProblems(draft);
  const personFor = (name: string) => {
    const match = customers.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
    return match ? { id: match.id, name: match.name, isNew: false } : { name, isNew: true };
  };

  return (
    <div className={`rounded-[18px] border border-ra-line bg-ra-card p-4 flex flex-col gap-2 ${saved ? "opacity-60" : ""}`}>
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold uppercase tracking-[0.5px] text-ra-stone">{KIND_TITLE[draft.kind]}</p>
        {saved ? (
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-ra-green-text">
            <Icon name="check" size={13} /> Saved
          </span>
        ) : (
          <button type="button" onClick={onRemove} aria-label={`Remove this ${KIND_TITLE[draft.kind].toLowerCase()}`} className="text-ra-stone hover:text-ra-ink -m-1 p-1">
            <Icon name="x" size={18} />
          </button>
        )}
      </div>

      {draft.kind === "sale" && (
        <>
          {draft.lines.map((line, i) => (
            <div key={`${line.productId}-${i}`} className="border-b border-ra-line-soft pb-2.5 mb-0.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15.5px] font-medium line-clamp-2">{line.name}</p>
                <p className="text-[15.5px] font-semibold ra-num shrink-0">{money(line.lineTotal)}</p>
              </div>
              <div className="flex items-center gap-2 mt-1.5">
                <NumberBox
                  label={`Quantity of ${line.name}`}
                  value={line.quantity}
                  width={68}
                  onCommit={(q) => onChange(recalcSale({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, quantity: q } : l)) }))}
                />
                <span className="text-[14px] text-ra-stone">{line.unitLabel.toLowerCase()} ×</span>
                <NumberBox
                  label={`Price of ${line.name}`}
                  value={line.unitPrice}
                  onCommit={(p) => onChange(recalcSale({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, unitPrice: p, priceFrom: "said" } : l)) }))}
                />
                {draft.lines.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${line.name}`}
                    onClick={() => onChange(recalcSale({ ...draft, lines: draft.lines.filter((_, j) => j !== i) }))}
                    className="text-ra-stone hover:text-ra-ink"
                  >
                    <Icon name="minus-circle" size={18} />
                  </button>
                )}
              </div>
              {line.priceFrom === "catalogue" && <Meta>Price from your product list</Meta>}
            </div>
          ))}
          <Row label="Discount">
            <NumberBox label="Discount" value={draft.discount} onCommit={(n) => onChange(recalcSale({ ...draft, discount: n }))} />
          </Row>
          <Row label="Total">
            <p className="text-[17px] font-semibold ra-num">{money(draft.total)}</p>
          </Row>
          <Row label="Customer" hint={draft.customer?.isNew ? "New customer: will be added" : null}>
            <TextBox label="Customer" value={draft.customer?.name ?? ""} placeholder="Walk-in" onCommit={(name) => onChange({ ...draft, customer: name ? personFor(name) : null })} />
          </Row>
          <div className="flex flex-col gap-1.5 py-1">
            <p className="text-[14px] font-medium text-ra-graphite">Payment{draft.paymentAssumed ? " (assumed: check)" : ""}</p>
            <Chips
              label="Payment"
              options={[...METHODS, { value: "mixed" as VoicePayMethod, label: "Cash + transfer" }]}
              value={draft.paymentMethod}
              onChange={(m) =>
                onChange(
                  recalcSale({
                    ...draft,
                    paymentMethod: m,
                    paymentAssumed: false,
                    cashAmount: m === "mixed" ? draft.amountPaid : undefined,
                    transferAmount: m === "mixed" ? 0 : undefined,
                  }),
                )
              }
            />
          </div>
          {draft.paymentMethod === "mixed" && (
            <Row label="Of which cash" hint={`Transfer: ${money(draft.transferAmount ?? 0)}`}>
              <NumberBox label="Cash part" value={draft.cashAmount ?? 0} onCommit={(n) => onChange(recalcSale({ ...draft, cashAmount: n }))} />
            </Row>
          )}
          <Row label="Paid now" hint={draft.amountOwed > 0 ? `Owing ${money(draft.amountOwed)}` : null}>
            <NumberBox label="Amount paid now" value={draft.amountPaid} onCommit={(n) => onChange(recalcSale({ ...draft, amountPaid: n }, true))} />
          </Row>
          {draft.amountOwed > 0 && draft.dueDate && <Meta>Will pay by {formatDay(draft.dueDate)}</Meta>}
          {draft.date && <Meta>Sold on {formatDay(draft.date)}</Meta>}
        </>
      )}

      {draft.kind === "add_stock" && (
        <>
          {draft.lines.map((line, i) => {
            const setLine = (patch: Partial<StockLine>) => onChange({ ...draft, lines: draft.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
            return (
              <div key={`${line.productId ?? line.name}-${i}`} className="border-b border-ra-line-soft pb-2 mb-0.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[15.5px] font-medium">{line.name}</p>
                  {line.isNew && <span className="text-[12px] font-semibold text-ra-brand-text bg-ra-brand-tint rounded-full px-2 py-0.5">New product</span>}
                </div>
                <Row label={`Quantity (${line.unit})`}>
                  <NumberBox label={`Quantity of ${line.name}`} value={line.quantity} width={76} onCommit={(q) => setLine({ quantity: q })} />
                </Row>
                {showCosts && (
                  <Row label="Buying price each" hint={line.costFrom === "catalogue" ? "From your product list" : null}>
                    <NumberBox label={`Buying price of ${line.name}`} value={line.unitCost} onCommit={(c) => setLine({ unitCost: c, costFrom: "said" })} />
                  </Row>
                )}
                <Row label="Selling price each" hint={line.sellingFrom === "catalogue" ? "Unchanged" : null}>
                  <NumberBox label={`Selling price of ${line.name}`} value={line.sellingPrice} onCommit={(p) => setLine({ sellingPrice: p, sellingFrom: "said" })} />
                </Row>
                {line.costChoiceNeeded && (
                  <div className="flex flex-col gap-1.5 py-1">
                    <p className="text-[14px] font-medium text-ra-graphite">The buying price changed. Value your stock at:</p>
                    <Chips
                      label="Stock value"
                      options={[
                        { value: "weighted" as const, label: "Average of old and new" },
                        { value: "new" as const, label: "New price" },
                        { value: "old" as const, label: "Old price" },
                      ]}
                      value={line.costStrategy}
                      onChange={(v) => setLine({ costStrategy: v })}
                    />
                  </div>
                )}
              </div>
            );
          })}
          <Row label="Supplier">
            <TextBox label="Supplier" value={draft.supplier ?? ""} placeholder="Optional" onCommit={(v) => onChange({ ...draft, supplier: v || undefined })} />
          </Row>
        </>
      )}

      {draft.kind === "new_debt" && (
        <>
          <Row label="Who owes" hint={draft.customer.isNew ? "New customer: will be added" : null}>
            <TextBox label="Who owes" value={draft.customer.name} onCommit={(name) => onChange({ ...draft, customer: personFor(name) })} />
          </Row>
          <Row label="Amount">
            <NumberBox label="Amount owed" value={draft.amount} onCommit={(n) => onChange({ ...draft, amount: n })} />
          </Row>
          {draft.dueDate && <Meta>Will pay by {formatDay(draft.dueDate)}</Meta>}
        </>
      )}

      {draft.kind === "debt_payment" && (
        <>
          <Row label="Paid by">
            <p className="text-[15.5px] font-medium">{draft.customer.name}</p>
          </Row>
          <Row label="Amount" hint={`Owes ${money(draft.totalOwed)} in total`}>
            <NumberBox label="Amount paid" value={draft.amount} onCommit={(n) => onChange(reallocatePayment(draft, n))} />
          </Row>
          <div className="flex flex-col gap-1.5 py-1">
            <p className="text-[14px] font-medium text-ra-graphite">Payment{draft.paymentAssumed ? " (assumed: check)" : ""}</p>
            <Chips label="Payment" options={METHODS} value={draft.paymentMethod} onChange={(m) => onChange({ ...draft, paymentMethod: m, paymentAssumed: false })} />
          </div>
          <Meta>Balance after: {money(Math.max(0, draft.totalOwed - draft.amount))}</Meta>
        </>
      )}

      {draft.kind === "expense" && (
        <>
          <Row label="Amount">
            <NumberBox label="Amount spent" value={draft.amount} onCommit={(n) => onChange({ ...draft, amount: n })} />
          </Row>
          <Row label="For">
            <TextBox label="Description" value={draft.description} onCommit={(v) => onChange({ ...draft, description: v })} />
          </Row>
          <Row label="Category">
            <select
              aria-label="Category"
              value={draft.category}
              onChange={(e) => onChange({ ...draft, category: e.target.value })}
              className={`${boxClass} w-44`}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Row>
          <div className="flex flex-col gap-1.5 py-1">
            <p className="text-[14px] font-medium text-ra-graphite">Paid by{draft.paymentAssumed ? " (assumed: check)" : ""}</p>
            <Chips label="Paid by" options={METHODS} value={draft.paymentMethod} onChange={(m) => onChange({ ...draft, paymentMethod: m, paymentAssumed: false })} />
          </div>
          {draft.date && <Meta>On {formatDay(draft.date)}</Meta>}
        </>
      )}

      {draft.notes
        .filter((n) => !n.startsWith("Price from") && !n.startsWith("Payment taken") && !n.startsWith("New customer"))
        .map((n) => (
          <Meta key={n}>{n}</Meta>
        ))}
      {!saved &&
        problems.map((p) => (
          <p key={p} className="flex items-start gap-1.5 text-[13.5px] text-ra-red-text">
            <Icon name="alert-circle" size={14} className="mt-[2px] shrink-0" />
            {p}
          </p>
        ))}
    </div>
  );
}
