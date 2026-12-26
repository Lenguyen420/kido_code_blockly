import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const broker = process.env.KIDO_E2E_ICHI_MQTT_URL;
const backend = process.env.KIDO_E2E_ICHI_BACKEND_DIR ?? resolve("../blockly_be/services/ichi-iot");
test.skip(!process.env.KIDO_E2E_ICHI_URL || !broker, "Requires Ichi Guest API and the test MQTT broker.");

test("Blockly Quick Setup opens its Dashboard, receives MQTT telemetry/ACK, and supports changing or removing the Guest link", async ({ page, browser, baseURL }) => {
  test.setTimeout(100_000);
  const title = "Đèn LED nhấp nháy";
  const path = "/api/ichi-iot";
  const headers = { Origin: new URL(baseURL!).origin, "X-Ichi-Guest": "1" };
  async function api<T>(context: BrowserContext, method: string, endpoint: string, status: number, data?: object): Promise<T> {
    const response = await context.request.fetch(path + endpoint, { method, headers, data });
    expect(response.status(), `${method} ${endpoint}`).toBe(status);
    return status === 204 ? undefined as T : (await response.json()).data as T;
  }
  async function openFromEditor(accessibleName: string): Promise<Page> {
    const popup = page.context().waitForEvent("page", { timeout: 15_000 });
    await page.getByRole("link", { name: accessibleName }).click();
    const opened = await popup;
    opened.setDefaultTimeout(12_000);
    return opened;
  }

  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Dùng mẫu" }).click();
  await expect(page).toHaveURL(/\/editor\/[\w-]+/, { timeout: 25_000 });
  await expect(page.locator(".blocklySvg").first()).toBeVisible({ timeout: 20_000 });
  const editor = page.url();
  const projectId = new URL(editor).pathname.split("/").at(-1)!;
  const endpoint = `/project-links/${projectId}`;
  const dashboard = await openFromEditor("Mở Ichi IoT Dashboard (tab mới)");
  await expect(dashboard.getByRole("heading", { name: "Thiết lập nhanh" })).toBeVisible({ timeout: 20_000 });
  await dashboard.getByLabel("Mẫu IoT").selectOption("smart-home");
  await dashboard.getByRole("button", { name: "Tạo và mở Dashboard" }).click();
  await expect(dashboard).toHaveURL(/\/iot\/dashboards\/[\w-]+$/, { timeout: 20_000 });
  const link = await api<{ dashboardId: string; deviceId: string; virtualPin: string }>(page.context(), "GET", endpoint, 200);
  expect(link.virtualPin).toBe("V0");
  await expect(dashboard).toHaveURL(`/iot/dashboards/${link.dashboardId}`);
  const toggle = dashboard.getByRole("switch", { name: "Đèn", exact: true });
  await expect(toggle).toBeDisabled();

  const devicePath = `/devices/${link.deviceId}`;
  const { token } = await api<{ token: string }>(page.context(), "POST", devicePath + "/token", 201);
  const simulator = spawn(process.execPath, ["scripts/simulate-esp32.js"], {
    cwd: backend, windowsHide: true, stdio: "ignore",
    env: { ...process.env, ICHI_MQTT_URL: broker, ICHI_SIMULATOR_DEVICE_ID: link.deviceId,
      ICHI_SIMULATOR_TOKEN: token, ICHI_SIMULATOR_PIN: "V1", ICHI_SIMULATOR_MESSAGES: "1", ICHI_SIMULATOR_PRESENCE: "1",
      ICHI_HEARTBEAT_INTERVAL_SECONDS: "1", ICHI_HEARTBEAT_TIMEOUT_SECONDS: "5", ICHI_SIMULATOR_LISTEN_MS: "30000" },
  });
  const simulatorExit = once(simulator, "close");
  const other = await browser.newContext({ baseURL });
  try {
    await expect(dashboard.locator('meter[aria-label="Nhiệt độ"]')).toBeVisible({ timeout: 8000 });
    await expect(toggle).toBeEnabled();
    await toggle.click();
    await expect(dashboard.getByText("Thiết bị xác nhận giá trị Bật.")).toBeVisible({ timeout: 8000 });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    const commands = await api<{ status: string; actualValue: boolean }[]>(page.context(), "GET", devicePath + "/commands", 200);
    expect(commands).toEqual([expect.objectContaining({ status: "acknowledged", actualValue: true })]);

    const visitor = await other.newPage();
    await visitor.goto("/iot/dashboards/" + link.dashboardId);
    await expect(visitor.getByText("Không tìm thấy bảng điều khiển.")).toBeVisible();
    expect(await api(other, "GET", endpoint, 200)).toBeNull();
    await api(other, "POST", endpoint + "/quick-setup", 404, { name: "Foreign", template: "led", source: { deviceId: link.deviceId } });

    const replacement = crypto.randomUUID();
    await api(page.context(), "POST", "/dashboards", 201, {
      id: replacement, name: "Dashboard thay thế", deviceId: link.deviceId, layouts: {}, widgets: [],
    });
    const settings = await openFromEditor("Thiết lập liên kết IoT (tab mới)");
    await expect(settings).toHaveURL(/\?edit=1$/);
    await expect(settings.getByRole("heading", { name: "Liên kết dự án Ichi IoT" })).toBeVisible();
    await settings.getByLabel("Virtual Pin").selectOption("V1");
    await settings.getByLabel("Dashboard", { exact: true }).selectOption(replacement);
    await settings.getByRole("button", { name: "Lưu liên kết" }).click();
    await expect(settings.getByText("Đã lưu liên kết.")).toBeVisible();
    expect(await api(page.context(), "GET", endpoint, 200)).toEqual({ ...link, virtualPin: "V1", dashboardId: replacement });
    const reopened = await openFromEditor("Mở Ichi IoT Dashboard (tab mới)");
    await expect(reopened).toHaveURL(`/iot/dashboards/${replacement}`);
    await reopened.close();

    await settings.getByRole("button", { name: "Hủy liên kết" }).click();
    await expect(settings.getByText("Đã hủy liên kết.")).toBeVisible();
    expect(await api(page.context(), "GET", endpoint, 200)).toBeNull();
    const unlinked = await openFromEditor("Mở Ichi IoT Dashboard (tab mới)");
    await expect(unlinked.getByRole("heading", { name: "Thiết lập nhanh" })).toBeVisible();
    await unlinked.getByRole("button", { name: "Liên kết Dashboard có sẵn" }).click();
    await expect(unlinked.getByLabel("Dashboard", { exact: true })).toBeVisible();
    await unlinked.getByRole("button", { name: "Thiết lập nhanh" }).click();
    await unlinked.getByLabel("Thiết bị", { exact: true }).selectOption("existing");
    await unlinked.getByLabel("Thiết bị có sẵn").selectOption(link.deviceId);
    await unlinked.getByRole("button", { name: "Tạo và mở Dashboard" }).click();
    await expect(unlinked).toHaveURL(/\/iot\/dashboards\/[\w-]+$/);
    const reused = await api<{ deviceId: string; virtualPin: string; dashboardId: string }>(page.context(), "GET", endpoint, 200);
    expect(reused).toMatchObject({ deviceId: link.deviceId, virtualPin: "V0" });
    expect(reused.dashboardId).not.toBe(link.dashboardId);
    expect(await api(page.context(), "GET", "/devices", 200)).toHaveLength(1);
    await expect(page).toHaveURL(editor);
    await expect(page.locator(".blocklySvg").first()).toBeVisible();
  } finally {
    simulator.kill();
    await simulatorExit;
    await other.close();
  }
});
