// The phone's Avatar (components/ui): initials on one of six tints, chosen
// from the name so the same person always gets the same colour.
const TONES = [
  "bg-ra-brand-tint text-ra-brand-text",
  "bg-ra-green-tint text-ra-green-text",
  "bg-ra-blue-tint text-ra-blue-text",
  "bg-ra-amber-tint text-ra-amber-text",
  "bg-ra-plum-tint text-ra-plum",
  "bg-ra-paper-deep text-ra-graphite",
];

export default function Avatar({ name, size = 36, tone }: { name?: string | null; size?: number; tone?: number }) {
  const clean = (typeof name === "string" ? name : "").trim();
  const initials =
    clean
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join("")
      .toUpperCase() || "·";
  const hash = tone ?? clean.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.38 }} className={`rounded-full inline-flex items-center justify-center shrink-0 font-semibold ${TONES[Math.abs(Math.trunc(hash)) % TONES.length]}`}>
      {initials}
    </span>
  );
}
