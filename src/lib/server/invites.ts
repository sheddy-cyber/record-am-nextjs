import "server-only";
import { createHash, randomBytes } from "node:crypto";

// Crockford-style alphabet: no 0/O or 1/I/L, so codes survive being read aloud or retyped.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A new 16-character invite code (about 79 bits), shown as XXXX-XXXX-XXXX-XXXX. */
export function generateInviteCode(): string {
  const bytes = randomBytes(16);
  let code = "";
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
  return code.match(/.{4}/g)!.join("-");
}

export function normaliseInviteCode(code: string): string {
  return code.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

/** Only this hash is stored, so a database leak doesn't reveal usable codes. */
export function hashInviteCode(code: string): string {
  return createHash("sha256").update(`record-am-invite:${normaliseInviteCode(code)}`).digest("hex");
}

export function inviteLink(origin: string, code: string): string {
  return `${origin}/signup?invite=${encodeURIComponent(code)}`;
}
