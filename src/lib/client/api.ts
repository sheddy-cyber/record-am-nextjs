export type ApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; error: string; code?: string };

/** JSON request to this website's own API. Cookies carry the session. */
export async function api<T = Record<string, unknown>>(
  url: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof data.error === "string" ? data.error : "Something went wrong. Please try again.",
        code: typeof data.code === "string" ? data.code : undefined,
      };
    }
    return { ok: true, ...(data as T) };
  } catch {
    return { ok: false, status: 0, error: "You appear to be offline. Check your connection and try again.", code: "offline" };
  }
}
