"use client";

import { useRef, useState } from "react";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button } from "@/components/ra/ui";
import { CURRENCY_SYMBOL } from "@/lib/shared/constants";
import { cleanSaleNotes } from "@/lib/shared/records";
import { receiptItemLines } from "@/lib/shared/receiptFigures";
import type { ReceiptView } from "@/lib/data/receipts";

export interface ReceiptBusiness {
  name: string;
  logoUrl?: string | null;
  branchName: string;
  address?: string | null;
  phone?: string | null;
}

const money = (value: number) =>
  `${CURRENCY_SYMBOL}${Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(iso),
  );

/** A Nigerian number in the international form WhatsApp links need, or null. */
export function whatsappNumber(phone?: string | null): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) return `234${digits.slice(1)}`;
  if (digits.length === 13 && digits.startsWith("234")) return digits;
  if (digits.length >= 10 && digits.length <= 15 && String(phone).trim().startsWith("+")) return digits;
  return null;
}

/** The receipt as a WhatsApp message (a link can't carry the picture). */
export function receiptText(view: ReceiptView, business: ReceiptBusiness): string {
  const f = view.figures;
  const isPayment = f.kind === "payment";
  const lines = receiptItemLines(view.items, f);
  const out: string[] = [`*${business.name}*`, `Receipt ${view.number} · ${when(view.createdAt)}`];
  if (isPayment && view.forSaleNumber) out.push(`For sale ${view.forSaleNumber}`);
  if (view.mergedFrom?.length) out.push(`Combines sales ${view.mergedFrom.join(", ")}`);
  if (view.customer?.name) out.push(`Customer: ${view.customer.name}`);
  out.push("");
  if (lines.length > 0) {
    if (isPayment) out.push(`Items in ${view.forSaleNumber ? `sale ${view.forSaleNumber}` : "the sale"}:`);
    for (const l of lines) out.push(`${l.quantity} × ${l.name} — ${money(l.lineTotal)}`);
    out.push("");
  }
  if (isPayment) {
    out.push(`*Paid now: ${money(f.paid)}*`);
    out.push(`Owed before this payment: ${money(f.payment?.owedBefore ?? 0)}`);
    out.push(`Paid so far: ${money(f.payment?.paidSoFar ?? f.paid)}`);
    out.push(f.owed > 0 ? `*Still owed: ${money(f.owed)}*` : "*Balance: Settled*");
  } else {
    if (f.discount > 0 && !f.overpaid) out.push(`Subtotal: ${money(f.subtotal)}`, `Discount: −${money(f.discount)}`);
    out.push(`*Total: ${money(f.total)}*`, `Paid: ${money(f.paid)}`);
    if (f.owed > 0) out.push(`*Balance owed: ${money(f.owed)}*`);
    if (f.forgiven) out.push(`Debt forgiven: ${f.forgivenAmount != null ? money(f.forgivenAmount) : "Nothing due"}`);
  }
  if (f.method) out.push(`Payment: ${f.method.label}`);
  const note = cleanSaleNotes(view.notes);
  if (note) out.push("", note);
  out.push("", "Thank you for your business");
  return out.join("\n");
}

/** The receipt itself, laid out like the phone app's. Always light, like paper. */
export function ReceiptCard({ view, business }: { view: ReceiptView; business: ReceiptBusiness }) {
  const f = view.figures;
  const isPayment = f.kind === "payment";
  const lines = receiptItemLines(view.items, f);
  const statusColor =
    f.status === "paid" || f.status === "settled"
      ? "text-ra-green-text"
      : f.status === "part_paid"
        ? "text-ra-amber-text"
        : f.status === "credit"
          ? "text-ra-red-text"
          : "text-ra-graphite";
  const dot =
    f.status === "paid" || f.status === "settled" ? "bg-ra-green-text" : f.status === "part_paid" ? "bg-ra-amber-text" : f.status === "credit" ? "bg-ra-red-text" : "bg-ra-graphite";
  const initials = (business.name || "B")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  const note = cleanSaleNotes(view.notes);

  return (
    <div className="ra-receipt w-[340px] rounded-[18px] border border-ra-line overflow-hidden font-[family-name:var(--font-geist-sans)]">
      <div className="flex flex-col items-center px-[22px] pt-[26px] text-center">
        {business.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={business.logoUrl} alt="" crossOrigin="anonymous" className="w-12 h-12 rounded-[14px] object-cover mb-3" />
        ) : (
          <span className="w-12 h-12 rounded-[14px] bg-ra-brand-tint text-ra-brand-text text-[19px] font-semibold inline-flex items-center justify-center mb-3">
            {initials}
          </span>
        )}
        <p className="text-[21px] font-semibold tracking-[-0.3px] leading-tight">{business.name}</p>
        <p className="text-[12px] text-ra-stone mt-1 leading-[17px]">{[business.branchName, business.address, business.phone].filter(Boolean).join(" · ")}</p>
      </div>

      <div className="flex items-end justify-between mx-[22px] mt-5 pb-3 border-b border-ra-line">
        <div>
          <p className="text-[13.5px] font-semibold">Receipt {view.number}</p>
          <p className="text-[12px] text-ra-stone mt-0.5">{when(view.createdAt)}</p>
          {view.mergedFrom?.length ? <p className="text-[12px] text-ra-stone mt-0.5 max-w-[190px]">Combines sales {view.mergedFrom.join(", ")}</p> : null}
          {isPayment && (view.forSaleNumber || f.payment?.number) ? (
            <p className="text-[12px] text-ra-stone mt-0.5">
              {[view.forSaleNumber ? `For sale ${view.forSaleNumber}` : null, f.payment?.number ? `payment ${f.payment.number}` : null].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
        <p className={`flex items-center gap-1.5 text-[12.5px] font-medium ${statusColor}`}>
          <span className={`w-[7px] h-[7px] rounded-full ${dot}`} />
          {f.statusLabel}
        </p>
      </div>

      {view.customer?.name ? (
        <div className="flex justify-between gap-3 px-[22px] pt-2 text-[13px]">
          <span className="text-ra-graphite">Customer</span>
          <span className="font-medium text-right truncate">
            {view.customer.name}
            {view.customer.phone ? ` · ${view.customer.phone}` : ""}
          </span>
        </div>
      ) : null}

      <div className="px-[22px] mt-2.5">
        {isPayment && lines.length > 0 ? (
          <p className="text-[11.5px] font-medium text-ra-stone mb-0.5">Items in {view.forSaleNumber ? `sale ${view.forSaleNumber}` : "the sale"}</p>
        ) : null}
        {lines.length > 0 ? (
          lines.map((line, index) => (
            <div key={line.key} className={`flex items-start py-[9px] ${index < lines.length - 1 ? "border-b border-ra-line-soft" : ""}`}>
              <div className="flex-1 pr-3">
                <p className="text-[14px] font-medium">{line.name}</p>
                <p className="text-[12px] text-ra-stone mt-0.5 ra-num">
                  {line.quantity} × {money(line.unitPrice)}
                  {line.discount > 0 ? `, less ${money(line.discount)}` : ""}
                </p>
              </div>
              <p className="text-[14px] font-semibold ra-num">{money(line.lineTotal)}</p>
            </div>
          ))
        ) : isPayment ? (
          <p className="py-[9px] text-[14px] font-medium">Payment towards an outstanding balance</p>
        ) : null}
      </div>

      <div className="mx-[22px] my-3 border-t border-dashed border-ra-line-strong" />

      <div className="px-[22px] flex flex-col gap-1.5">
        {isPayment ? (
          <>
            <TotalRow label="Paid now" value={money(f.paid)} />
            <Row label="Owed before this payment" value={money(f.payment?.owedBefore ?? 0)} />
            <Row label={f.payment?.hasSale ? "Sale total" : "Debt"} value={money(f.payment?.saleTotal ?? 0)} />
            <Row label="Paid so far" value={money(f.payment?.paidSoFar ?? f.paid)} />
            <Row
              label={f.owed > 0 ? "Still owed" : "Balance"}
              value={f.owed > 0 ? money(f.owed) : "Settled"}
              strong
              tone={f.owed > 0 ? "text-ra-red-text" : "text-ra-green-text"}
            />
          </>
        ) : (
          <>
            {f.discount > 0 && !f.overpaid ? (
              <>
                <Row label="Subtotal" value={money(f.subtotal)} />
                <Row label="Discount" value={`−${money(f.discount)}`} />
              </>
            ) : null}
            {f.tax > 0 ? <Row label="Tax" value={money(f.tax)} /> : null}
            <TotalRow label="Total" value={money(f.total)} />
            <Row label="Paid" value={money(f.paid)} />
            {f.owed > 0 ? <Row label="Balance owed" value={money(f.owed)} strong tone="text-ra-red-text" /> : null}
            {f.forgiven ? <Row label="Debt forgiven" value={f.forgivenAmount != null ? money(f.forgivenAmount) : "Nothing due"} strong /> : null}
          </>
        )}
        {f.method ? (
          <>
            <div className="mt-2">
              <Row label="Payment" value={f.method.label} />
            </div>
            {f.method.parts.map((part) => (
              <Row key={part.label} label={part.label} value={money(part.amount)} small />
            ))}
          </>
        ) : null}
      </div>

      <div className="mt-4 px-[22px] pt-[18px] pb-[22px] bg-ra-paper-deep/60 text-center">
        {note ? <p className="text-[12.5px] text-ra-graphite mb-2.5 leading-[18px]">{note}</p> : null}
        <p className="text-[13px] font-semibold">Thank you for your business</p>
        <p className="text-[11px] text-ra-pebble mt-1">Prepared by Record Am</p>
      </div>
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between mb-0.5">
      <span className="text-[15px] font-semibold">{label}</span>
      <span className="text-[28px] font-semibold tracking-[-0.5px] ra-num">{value}</span>
    </div>
  );
}

function Row({ label, value, strong, small, tone }: { label: string; value: string; strong?: boolean; small?: boolean; tone?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={`${small ? "text-[12px]" : "text-[13px]"} ${strong ? `font-semibold ${tone ?? "text-ra-ink"}` : "text-ra-graphite"}`}>{label}</span>
      <span className={`${small ? "text-[12px] text-ra-graphite" : "text-[13px]"} ${strong ? "font-semibold" : "font-medium"} ${tone ?? ""} text-right ra-num`}>
        {value}
      </span>
    </div>
  );
}

/** Receipt preview with Save image, Share, WhatsApp and Print. */
export function ReceiptSheet({
  view,
  business,
  fromDevice,
  checking,
  onClose,
}: {
  view: ReceiptView;
  business: ReceiptBusiness;
  fromDevice?: boolean;
  /** Still being checked against the server: sending waits until it's final. */
  checking?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<"save" | "share" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileName = `Receipt-${view.number}.png`;

  const picture = async (): Promise<Blob> => {
    const node = ref.current?.querySelector(".ra-receipt") as HTMLElement | null;
    if (!node) throw new Error("Receipt not ready");
    const { toBlob } = await import("html-to-image");
    const blob = await toBlob(node, { pixelRatio: 3, cacheBust: true, backgroundColor: "#ffffff" });
    if (!blob) throw new Error("Couldn't make the picture");
    return blob;
  };

  const download = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const save = async () => {
    setBusy("save");
    setMessage(null);
    try {
      download(await picture());
      setMessage("Saved to your downloads.");
    } catch {
      setMessage("The picture couldn't be made. Try Print instead.");
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    setBusy("share");
    setMessage(null);
    try {
      const file = new File([await picture()], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Receipt ${view.number}` });
      } else {
        download(file);
        setMessage("This browser can't share pictures, so it was saved to your downloads instead.");
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setMessage("The receipt couldn't be shared. Try Save image instead.");
    } finally {
      setBusy(null);
    }
  };

  const whatsapp = () => {
    const to = whatsappNumber(view.customer?.phone);
    const text = encodeURIComponent(receiptText(view, business));
    window.open(to ? `https://wa.me/${to}?text=${text}` : `https://wa.me/?text=${text}`, "_blank", "noopener");
  };

  const customerOnWhatsapp = whatsappNumber(view.customer?.phone);

  return (
    <Sheet title="Receipt" onClose={onClose}>
      {fromDevice ? (
        <p className="mb-3 text-[13px] text-ra-amber-text flex items-start gap-1.5">
          <Icon name="wifi-off" size={14} className="mt-0.5 shrink-0" />{" "}Made from the copy on this device. Debt payments made since may not show until you&apos;re back online.
        </p>
      ) : null}
      <div ref={ref} className="flex justify-center -mx-1 overflow-x-auto">
        <ReceiptCard view={view} business={business} />
      </div>
      {checking ? <p className="mt-3 text-[13px] text-ra-stone text-center">Checking for payments made since…</p> : null}
      {message ? <p className="mt-3 text-[13px] text-ra-graphite text-center">{message}</p> : null}
      <div className="grid grid-cols-2 gap-2.5 mt-4">
        <Button variant="secondary" icon="download" loading={busy === "save"} disabled={checking} onClick={save}>
          Save image
        </Button>
        <Button icon="share" loading={busy === "share"} disabled={checking} onClick={share}>
          Share
        </Button>
        <Button variant="tinted" icon="phone" disabled={checking} onClick={whatsapp}>
          {customerOnWhatsapp ? "WhatsApp customer" : "WhatsApp"}
        </Button>
        <Button variant="secondary" icon="file-text" disabled={checking} onClick={() => window.print()}>
          Print
        </Button>
      </div>
    </Sheet>
  );
}
