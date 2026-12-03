// Shared by the browser forms and the server so both apply the same rules
// as the phone app.

export const normaliseEmail = (value: string) => value.trim().toLowerCase();

export const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normaliseEmail(value));

export function passwordProblem(password: string): string | undefined {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 72) return "Use 72 characters or fewer.";
  if (!/[A-Za-z]/.test(password) || !/[0-9\W_]/.test(password)) return "Include letters and a number or symbol.";
  return undefined;
}

export function friendlyAuthError(error: unknown, fallback = "We couldn't complete that. Please try again."): string {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error ?? "");
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Incorrect email or password.";
  if (m.includes("email not confirmed")) return "Confirm your email first: enter the code we sent you.";
  if (m.includes("email rate limit") || m.includes("over_email_send_rate_limit"))
    return "Too many emails were sent recently. Please try again in an hour.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Please wait a few minutes.";
  if (m.includes("expired") || m.includes("invalid otp") || m.includes("token has expired") || m.includes("otp"))
    return "That code is wrong or has expired. Request a new one.";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "An account with this email already exists. Sign in instead.";
  if (m.includes("password should be") || m.includes("weak password")) return "Choose a stronger password.";
  if (m.includes("same password")) return "Choose a password you haven't used here before.";
  if (m.includes("fetch failed") || m.includes("network")) return "The server couldn't be reached. Try again.";
  if (m.includes("invalid totp") || m.includes("mfa")) return "That authenticator code is wrong. Try the newest code.";
  return fallback;
}
