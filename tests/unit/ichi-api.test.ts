import { afterEach, describe, expect, it, vi } from "vitest";

const session = (expired = false) => Response.json({ data: { guestId: "guest:local", accessExpiresAt: Date.now() + (expired ? -1000 : 300_000) } });

async function client(fetch: typeof globalThis.fetch) {
  vi.resetModules();
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("navigator", {});
  return import("@/services/ichi-api");
}

afterEach(() => vi.unstubAllGlobals());

describe("Ichi Guest REST client", () => {
  it("reopens an expired session without replaying a write under a new owner", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(session(true))
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ data: { guestId: "guest:new", accessExpiresAt: Date.now() + 300_000 } }));
    const api = await client(fetch);
    await api.startIchiGuest();
    let restarted: ReturnType<typeof api.startIchiGuest> | undefined;
    api.onIchiSessionInvalidated((resume) => {
      if (resume) restarted = api.startIchiGuest();
    });
    await expect(api.ichiData("/devices/id/commands", "POST", { value: true })).rejects.toMatchObject({ status: 401 });
    await expect(restarted).resolves.toMatchObject({ guestId: "guest:new" });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      "/api/ichi-iot/guest/session", "/api/ichi-iot/guest/session/refresh", "/api/ichi-iot/guest/session",
    ]);
  });

  it("coalesces a concurrent refresh before dispatching requests", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(session(true))
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(Response.json({ data: "first" }))
      .mockResolvedValueOnce(Response.json({ data: "second" }));
    const { startIchiGuest, ichiData } = await client(fetch);
    await startIchiGuest();
    await expect(Promise.all([ichiData("/devices"), ichiData("/dashboards")])).resolves.toEqual(["first", "second"]);
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      "/api/ichi-iot/guest/session", "/api/ichi-iot/guest/session/refresh", "/api/ichi-iot/devices", "/api/ichi-iot/dashboards",
    ]);
  });

  it("retries an unauthorized read after refresh without replaying a command", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(session())
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({}, { status: 401 }));
    const { startIchiGuest, ichiData } = await client(fetch);
    await startIchiGuest();
    await expect(ichiData("/devices")).resolves.toEqual([]);
    await expect(ichiData("/devices/id/commands", "POST", { value: true })).rejects.toMatchObject({ status: 401 });
    expect(fetch.mock.calls.filter(([path, init]) => String(path).endsWith("/commands") && init?.method === "POST")).toHaveLength(1);
  });

  it("surfaces ambiguous transport failures without resending", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(session()).mockRejectedValueOnce(new TypeError("network"));
    const { startIchiGuest, ichiData } = await client(fetch);
    await startIchiGuest();
    await expect(ichiData("/devices/id/commands", "POST", { value: true })).rejects.toMatchObject({ status: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
