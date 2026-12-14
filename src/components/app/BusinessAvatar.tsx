"use client";

import { useState } from "react";

/** The business's logo, or its initials on the brand tint (the phone's BusinessAvatar). */
export default function BusinessAvatar({ name, logoUrl, size = 40 }: { name: string; logoUrl?: string | null; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const initials = (name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const radius = Math.round(size * 0.3);
  if (logoUrl && failed !== logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size, borderRadius: radius }}
        className="object-cover bg-ra-card border border-ra-line shrink-0"
        onError={() => setFailed(logoUrl)}
      />
    );
  }
  return (
    <span style={{ width: size, height: size, borderRadius: radius, fontSize: size * 0.4 }} className="bg-ra-brand-tint text-ra-brand-text font-semibold inline-flex items-center justify-center shrink-0">
      {initials || "B"}
    </span>
  );
}
