export const studioApiUrl = (process.env.NEXT_PUBLIC_KIDO_API_URL ?? "").trim().replace(/\/+$/, "");
const guestMode = process.env.NEXT_PUBLIC_KIDO_GUEST_MODE ?? (process.env.NODE_ENV === "production" ? "1" : "0");
export const studioApiEnabled = guestMode === "0" && studioApiUrl.length > 0;

export class StudioApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";
export type Resource = "projects" | "devices" | "dashboards";

export function studioRecordPath(resource: Resource, id: string) {
  return `/${resource}/${encodeURIComponent(id)}`;
}

async function request(path: string, method: Method, body?: object, revision?: string) {
  if (!studioApiUrl) throw new Error("Chưa cấu hình NEXT_PUBLIC_KIDO_API_URL cho frontend.");
  let response: Response;
  try {
    response = await fetch(studioApiUrl + path, {
      method,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(revision ? { "X-Studio-Revision": revision } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("Không thể kết nối API Kido Code. Kiểm tra máy chủ và địa chỉ API.");
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = Array.isArray(problem?.message) ? problem.message.join(" · ") : problem?.message;
    throw new StudioApiError(response.status, message || `API trả lỗi HTTP ${response.status}.`);
  }
  return response;
}

export async function studioData<T>(path: string, method: Method = "GET", body?: object) {
  return ((await (await request(path, method, body)).json()) as { data: T }).data;
}

export async function checkStudioApi() {
  const health = await (await request("/health", "GET")).json() as { status?: string };
  if (health.status !== "ok") throw new Error("API Kido Code chưa sẵn sàng.");
}

function isStatus(error: unknown, status: number) {
  return error instanceof StudioApiError && error.status === status;
}

async function fetchRecord<T>(resource: Resource, id: string) {
  try {
    const response = await request(studioRecordPath(resource, id), "GET");
    const { data } = await response.json() as { data: T };
    return { data, revision: response.headers.get("X-Studio-Revision") ?? undefined };
  } catch (error) {
    if (!isStatus(error, 404)) throw error;
  }
}

export async function getStudioRecord<T>(resource: Resource, id: string) {
  return (await fetchRecord<T>(resource, id))?.data;
}

export async function listStudioRecords<T extends { id: string }>(resource: Resource, maximum = Infinity) {
  const result: T[] = [];
  const seen = new Set<string>();
  let offset = 0;
  while (offset <= 100_000 && result.length < maximum) {
    const limit = Math.min(100, maximum - result.length);
    const { data, pagination } = await (await request(
      `/${resource}?limit=${limit}&offset=${offset}`, "GET",
    )).json() as { data: T[]; pagination: { hasMore: boolean } };
    for (const record of data) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      result.push(record);
    }
    if (!pagination.hasMore || !data.length) return result;
    offset += data.length;
  }
  if (result.length >= maximum) return result;
  throw new Error("Danh sách dữ liệu vượt giới hạn phân trang của API.");
}

export async function saveStudioRecord<T extends { id: string }>(resource: Resource, value: T) {
  try {
    await studioData(`/${resource}`, "POST", value);
  } catch (error) {
    if (!isStatus(error, 409)) throw error;
    const { id, ...fields } = value;
    const body = { ...fields } as Record<string, unknown>;
    if (resource === "projects") {
      delete body.createdAt;
      delete body.updatedAt;
      body.deviceId ??= null;
    }
    await studioData(studioRecordPath(resource, id), "PATCH", body);
  }
}

export async function removeStudioRecord(resource: Resource, id: string) {
  try {
    await request(studioRecordPath(resource, id), "DELETE");
  } catch (error) {
    if (!isStatus(error, 404)) throw error;
  }
}

export async function changeStudioRecord<T extends { id: string }>(
  resource: Resource, id: string, change: (value: T) => T, validate: (value: T) => T,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await fetchRecord<T>(resource, id);
    if (!snapshot) throw new StudioApiError(404, "Bản ghi không còn tồn tại.");
    const next = change(snapshot.data);
    const validated = validate(next);
    const changes: Record<string, unknown> = {};
    for (const key of Object.keys(next) as (keyof T & string)[]) {
      if (key !== "id" && !Object.is(snapshot.data[key], next[key])) changes[key] = validated[key];
    }
    if (!Object.keys(changes).length) return snapshot.data;
    try {
      const response = await request(studioRecordPath(resource, id), "PATCH", changes, snapshot.revision);
      return ((await response.json()) as { data: T }).data;
    } catch (error) {
      if (!isStatus(error, 412) || attempt === 3) throw error;
    }
  }
  throw new Error("Dữ liệu thay đổi trong khi cập nhật.");
}
