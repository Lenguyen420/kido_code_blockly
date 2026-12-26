import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const broker = process.env.KIDO_E2E_ICHI_MQTT_URL;
const service = process.env.KIDO_E2E_ICHI_BACKEND_DIR ?? resolve("../blockly_be/services/ichi-iot");
test.skip(!process.env.KIDO_E2E_ICHI_URL || !broker, "Run with the Ichi service and its test MQTT broker.");

test("Ichi realtime uses one socket, refreshes on reconnect and receives telemetry and execution ACK", async ({ page, request, baseURL }) => {
  test.setTimeout(100_000);
  const children = new Set<ChildProcess>();
  let subscriptions = 0;
  let unsubscriptions = 0;
  let refreshes = 0;
  let posts = 0;
  let deviceId = "";
  let dashboardId = "";
  let spareDeviceId = "";
  let spareDashboardId = "";

  await page.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    const connections = new Set<WebSocket>();
    window.WebSocket = class extends NativeSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (!String(url).includes("/api/ichi-iot/socket.io")) return;
        connections.add(this);
        this.addEventListener("close", () => connections.delete(this), { once: true });
      }
    };
    Object.defineProperty(window, "ichiTestSocketCount", {
      get: () => [...connections].filter((socket) => socket.readyState < WebSocket.CLOSING).length,
    });
    window.addEventListener("ichi-test-disconnect", () => {
      for (const socket of connections) socket.close(4000);
    });
  });
  page.on("websocket", (socket) => {
    if (!socket.url().includes("/api/ichi-iot/socket.io")) return;
    socket.on("framesent", ({ payload }) => {
      const frame = String(payload);
      if (frame.includes('"device:subscribe"')) subscriptions++;
      if (frame.includes('"device:unsubscribe"')) unsubscriptions++;
    });
  });
  page.on("request", (request) => {
    if (request.url().endsWith("/guest/session/refresh")) refreshes++;
    if (request.method() === "POST" && request.url().endsWith("/commands")) posts++;
  });

  const socketCount = () => page.evaluate(() => Reflect.get(window, "ichiTestSocketCount") as number);
  const status = page.getByRole("status", { name: "Trạng thái Ichi IoT" });
  const headers = { Origin: new URL(baseURL!).origin, "X-Ichi-Guest": "1" };
  async function api<T = undefined>(method: string, path: string, expected: number, data?: object): Promise<T> {
    const result = await page.context().request.fetch("/api/ichi-iot" + path, { method, headers, data });
    expect(result.status(), method + " " + path).toBe(expected);
    return expected === 204 ? undefined as T : (await result.json()).data as T;
  }

  function simulate(token: string, pin: string, duration: number) {
    const child = spawn(process.execPath, ["scripts/simulate-esp32.js"], {
      cwd: service, windowsHide: true, stdio: "ignore",
      env: { ...process.env, ICHI_MQTT_URL: broker, ICHI_SIMULATOR_DEVICE_ID: deviceId,
        ICHI_SIMULATOR_TOKEN: token, ICHI_SIMULATOR_PIN: pin, ICHI_SIMULATOR_MESSAGES: "1",
        ICHI_SIMULATOR_PRESENCE: "1", ICHI_SIMULATOR_DISCONNECT: "graceful",
        ICHI_HEARTBEAT_INTERVAL_SECONDS: "1", ICHI_HEARTBEAT_TIMEOUT_SECONDS: "5",
        ICHI_SIMULATOR_LISTEN_MS: String(duration) },
    });
    children.add(child);
    return once(child, "close").finally(() => children.delete(child));
  }

  try {
    expect((await request.get("/api/ichi-iot/devices")).status()).toBe(401);
    await page.goto("/iot/dashboards");
    await expect(status).toContainText("Realtime · Đã kết nối", { timeout: 20_000 });
    const device = await api<{ deviceId: string }>("POST", "/devices", 201, {
      name: "Realtime simulator", boardType: "esp32",
    });
    deviceId = device.deviceId;
    const { token } = await api<{ token: string }>("POST", "/devices/" + deviceId + "/token", 201);
    for (const [virtualPin, name, dataType, direction] of [
      ["V0", "Nhiệt độ", "float", "input"], ["V1", "Độ ẩm", "float", "input"], ["V2", "Relay", "boolean", "output"],
    ]) {
      await api("POST", "/devices/" + deviceId + "/datastreams", 201, { virtualPin, name, dataType, direction });
    }
    const boardId = crypto.randomUUID();
    await api("POST", "/dashboards", 201, { id: boardId, name: "Realtime simulator dashboard", deviceId, layouts: {},
      widgets: [
        ["gauge", "Nhiệt độ", "V0"], ["value", "Độ ẩm", "V1"], ["button", "Relay", "V2"],
      ].map(([type, title, channelId], i) => ({
        id: crypto.randomUUID(), type, deviceId, channelId, config: { title }, layout: { x: i * 4, y: 0, w: 4, h: 3 },
      })),
    });
    dashboardId = boardId;
    spareDeviceId = (await api<{ deviceId: string }>("POST", "/devices", 201, {
      name: "Spare realtime device", boardType: "esp32",
    })).deviceId;
    const spareId = crypto.randomUUID();
    await api("POST", "/dashboards", 201, { id: spareId, name: "Spare dashboard", deviceId: spareDeviceId, layouts: {}, widgets: [] });
    spareDashboardId = spareId;
    await page.reload();
    await expect(status).toContainText("Realtime · Đã kết nối", { timeout: 20_000 });
    await expect.poll(() => subscriptions).toBeGreaterThanOrEqual(2);
    const baseline = subscriptions;
    const beforeFirstUnsubscribe = unsubscriptions;
    await page.getByRole("link", { name: /Realtime simulator dashboard/ }).first().click();
    await expect(page.getByRole("heading", { name: "Realtime simulator dashboard" })).toBeVisible();
    await expect.poll(() => unsubscriptions).toBeGreaterThan(beforeFirstUnsubscribe);
    expect(subscriptions - baseline).toBeLessThanOrEqual(1);
    await expect.poll(socketCount).toBe(1);
    const relay = page.getByRole("button", { name: "Relay" });
    await expect(relay).toBeDisabled();
    expect(await simulate(token, "V0", 0)).toEqual([0, null]);
    await expect(page.locator('meter[aria-label="Nhiệt độ"]')).toBeVisible({ timeout: 5000 });
    await expect(relay).toBeDisabled({ timeout: 6000 });

    const receivedBefore = refreshes;
    const subscribedBefore = subscriptions;
    await page.context().clearCookies({ name: /^(?:__Host-)?ichi_guest_access$/ });
    await page.evaluate(() => window.dispatchEvent(new Event("ichi-test-disconnect")));
    await expect.poll(() => refreshes - receivedBefore, { timeout: 20_000 }).toBe(1);
    await expect.poll(() => subscriptions - subscribedBefore, { timeout: 20_000 }).toBe(1);
    await expect(status).toContainText("Realtime · Đã kết nối");
    await expect.poll(socketCount).toBe(1);
    await expect(page.locator('meter[aria-label="Nhiệt độ"]')).toBeVisible();

    const simulated = simulate(token, "V1", 15000);
    const humidity = page.locator("article").filter({ has: page.getByRole("heading", { name: "Độ ẩm" }) });
    await expect(humidity).not.toContainText("Chưa có dữ liệu", { timeout: 6500 });
    await expect(relay).toBeEnabled();
    await relay.click();
    await expect(page.getByText("Thiết bị xác nhận giá trị Bật.")).toBeVisible({ timeout: 6500 });
    expect(posts).toBe(1);
    const list = await page.context().request.get("/api/ichi-iot/devices/" + deviceId + "/commands");
    const records = (await list.json()).data;
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe("acknowledged");
    expect(await simulated).toEqual([0, null]);
    await expect(relay).toBeDisabled({ timeout: 6000 });

    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page.getByRole("link", { name: /Spare dashboard/ }).first()).toBeVisible();
    await expect.poll(() => subscriptions).toBeGreaterThan(subscribedBefore + 1);
    const unsubs = unsubscriptions;
    await page.getByRole("link", { name: /Spare dashboard/ }).first().click();
    await expect.poll(() => unsubscriptions).toBeGreaterThan(unsubs);
    await page.getByRole("navigation", { name: "Lối tắt" }).getByRole("link", { name: "Dự án", exact: true }).click();
    await expect(page).toHaveURL("/projects");
    await expect.poll(socketCount).toBe(0);
  } finally {
    for (const child of children) child.kill();
    if (spareDashboardId) await api("DELETE", "/dashboards/" + spareDashboardId, 204);
    if (spareDeviceId) await api("DELETE", "/devices/" + spareDeviceId, 204);
    if (dashboardId) await api("DELETE", "/dashboards/" + dashboardId, 204);
    if (deviceId) await api("DELETE", "/devices/" + deviceId, 204);
    await api("DELETE", "/guest/session", 204);
  }
});
