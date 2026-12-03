// Same scoring and labels as the phone app's PasswordStrength.
const STRENGTH = [
  { label: "Too short", bar: "bg-ra-red", text: "text-ra-red-text" },
  { label: "Weak", bar: "bg-ra-red", text: "text-ra-red-text" },
  { label: "Fair", bar: "bg-ra-amber", text: "text-ra-amber-text" },
  { label: "Good", bar: "bg-ra-green", text: "text-ra-green-text" },
  { label: "Strong", bar: "bg-ra-green", text: "text-ra-green-text" },
];

export function scorePassword(password: string) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(score, 4);
}

export default function PasswordStrength({ password }: { password: string }) {
  if (!password) return null;
  const score = scorePassword(password);
  const meta = STRENGTH[score];
  return (
    <div className="-mt-1.5 mb-4 flex items-center gap-2.5" aria-live="polite">
      <div className="flex-1 flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`flex-1 h-[3px] rounded-full ${i < score ? meta.bar : "bg-ra-line"}`} />
        ))}
      </div>
      <span className={`text-[12px] font-medium min-w-[60px] text-right ${meta.text}`}>{meta.label}</span>
    </div>
  );
}
