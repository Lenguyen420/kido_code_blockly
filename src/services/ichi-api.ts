import type { IchiHealth, IchiPage, IchiSession } from "@/core/iot/ichi-types";

const base = "/api/ichi-iot";
const timeoutMs = 8_000;
const renewBeforeMs = 4_000;
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class IchiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const messages: Record<number, string> = {
  401: "Phiên khách đã hết hạn.",
  403: "Yêu cầu Ichi IoT bị từ chối.",
  404: "Không tìm thấy tài nguyên Ichi IoT.",
  429: "Đã đạt giới hạn yêu cầu. Vui lòng thử lại sau.",
  503: "Dịch vụ Ichi IoT tạm thời không khả dụng.",
};

const changedSession = () => new IchiError(409, "Phiên khách đã thay đổi. Tải lại trang để tiếp tục.");
let guest: IchiSession | undefined;
let pending: Promise<IchiSession> | undefined;
const invalidation = new Set<(resume: boolean) => void>();
export const getIchiGuest = () => guest;
export function onIchiSessionInvalidated(listener: (resume: boolean) => void) {
  invalidation.add(listener);
  return () => { invalidation.delete(listener); };
}

function invalidate(resume = true) {
  guest = undefined;
  for (const listener of invalidation) listener(resume);
}

async function request<T>(path: string, method: Method, body?: unknown, owner?: string): Promise<T> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(base + path, {
      method, credentials: "same-origin", cache: "no-store", redirect: "error", signal,
      headers: { "X-Ichi-Guest": "1", ...(owner && { "X-Ichi-Guest-Owner": owner }),
        ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return undefined as T;
    const payload = await response.json().catch((failure) => {
      if (signal.aborted) throw failure;
      return null;
    });
    if (!response.ok || !payload) {
      if (response.status === 409 && payload?.message === "The Guest Session changed. Reload the Ichi Dashboard.")
        throw changedSession();
      const detail = response.status >= 400 && response.status < 500 && typeof payload?.message === "string"
        ? payload.message : undefined;
      throw new IchiError(response.status, messages[response.status] ?? detail ?? "Không thể đọc phản hồi Ichi IoT.");
    }
    return payload as T;
  } catch (failure) {
    if (failure instanceof IchiError) throw failure;
    throw new IchiError(signal.aborted ? 408 : 0, signal.aborted
      ? "Ichi IoT phản hồi quá thời hạn." : "Không thể kết nối Ichi IoT Backend.");
  }
}

async function serializeSession<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks ? await navigator.locks.request("ichi-guest-session", operation) : operation();
}

function openSession(create: boolean, expected = guest?.guestId) {
  let expired = false;
  return pending ??= serializeSession(async () => {
    try {
      const { data } = await request<{ data: IchiSession }>(create ? "/guest/session" : "/guest/session/refresh", "POST",
        undefined, create ? undefined : expected);
      if (!create && expected && data.guestId !== expected) throw changedSession();
      guest = data;
      return data;
    } catch (failure) {
      expired = !create && failure instanceof IchiError && [401, 409].includes(failure.status) && guest?.guestId === expected;
      throw failure;
    }
  }).finally(() => {
    pending = undefined;
    if (expired) invalidate();
  });
}

export const startIchiGuest = () => openSession(true);
export const resumeIchiGuest = () => guest ? ensureIchiGuest(guest.guestId) : openSession(false);
export async function ensureIchiGuest(owner?: string, force = false) {
  if (!owner || guest?.guestId !== owner)
    throw new IchiError(401, messages[401]);
  const current = !force && guest.accessExpiresAt > Date.now() + renewBeforeMs ? guest : await openSession(false, owner);
  if (current.guestId !== owner) throw changedSession();
  return current;
}

export async function endIchiGuest() {
  await serializeSession(async () => {
    await request("/guest/session", "DELETE", undefined, guest?.guestId);
    invalidate(false);
  });
}
export async function recoverIchiGuest(code: string) {
  return serializeSession(async () => {
    const { data } = await request<{ data: IchiSession }>("/guest/recover", "POST", { code });
    invalidate(false);
    guest = data;
    return data;
  });
}

async function authenticated<T>(path: string, method: Method, body?: unknown) {
  const owner = guest?.guestId;
  const session = await ensureIchiGuest(owner);
  const expected = session.guestId;
  try { return await request<T>(path, method, body, expected); }
  catch (failure) {
    if (!(failure instanceof IchiError)) throw failure;
    if (failure.status === 409 && failure.message === changedSession().message && guest?.guestId === expected) invalidate();
    if (failure.status !== 401 || method !== "GET") throw failure;
    await ensureIchiGuest(expected, guest?.accessExpiresAt === session.accessExpiresAt);
    return request<T>(path, method, body, expected);
  }
}

export const ichiHealth = () => request<IchiHealth>("/health", "GET");
export async function ichiData<T>(path: string, method: Method = "GET", body?: unknown) {
  return (await authenticated<{ data: T } | undefined>(path, method, body))?.data as T;
}

export function ichiPage<T>(path: string, query: Record<string, string | number | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined) params.set(key, String(value));
  return authenticated<IchiPage<T>>(path + (params.size ? "?" + params : ""), "GET");
}

export async function ichiList<T>(path: string, filters: Record<string, string | undefined> = {}) {
  const items: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await ichiPage<T>(path, { ...filters, limit: 100, offset });
    items.push(...page.data);
    if (!page.pagination.hasMore) return items;
  }
}
