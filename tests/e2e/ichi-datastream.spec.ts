import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test.skip(!process.env.KIDO_E2E_ICHI_URL || !process.env.KIDO_E2E_ICHI_MQTT_URL, "Requires the isolated Ichi and MQTT fixtures.");

test("Guest Datastream CRUD, validation, realtime values and Widget binding", async ({ page, browser, baseURL }) => {
  test.setTimeout(80_000);
  const origin = new URL(baseURL!).origin;
  const headers = { Origin: origin, "X-Ichi-Guest": "1" };
  const suffix = crypto.randomUUID().slice(0, 6);
  let devicePath = "";
  let dashboardPath = "";
  let simulator: ReturnType<typeof spawn> | undefined;

  async function api<T = undefined>(method: string, path: string, status: number, data?: object) {
    const response = await page.context().request.fetch("/api/ichi-iot" + path, { method, data, headers });
    expect(response.status(), method + " " + path).toBe(status);
    return status === 204 ? undefined as T : (await response.json()).data as T;
  }

  const add = () => page.getByRole("button", { name: "Thêm kênh" }).click();
  const save = () => page.getByRole("button", { name: "Lưu kênh" }).click();
  async function fill(pin: string, name: string, type: string, direction: string) {
    await page.getByLabel("Virtual Pin").fill(pin);
    await page.getByLabel("Tên kênh").fill(name);
    await page.getByLabel("Kiểu dữ liệu").selectOption(type);
    await page.getByLabel("Quyền truy cập").selectOption(direction);
  }

  await page.goto("/iot/devices");
  await expect(page.getByRole("button", { name: "Thêm thiết bị" })).toBeVisible();
  const dashboardPage = await page.context().newPage();
  const foreign = await browser.newContext({ baseURL });
  try {
    const { deviceId } = await api<{ deviceId: string }>("POST", "/devices", 201, { name: "FE06 " + suffix, boardType: "esp32" });
    devicePath = "/devices/" + deviceId;
    const streams = devicePath + "/datastreams";
    await page.goto("/iot" + streams);
    await add();
    await fill("V256", "Số lượng", "integer", "read-write");
    await save();
    await expect(page.getByText("Chọn Virtual Pin từ V0 đến V255.")).toBeVisible();
    await page.getByLabel("Virtual Pin").fill("V0");
    await page.getByLabel("Giá trị nhỏ nhất").fill("9");
    await page.getByLabel("Giá trị lớn nhất").fill("2");
    await save();
    await expect(page.getByText(/Giá trị nhỏ nhất phải nhỏ hơn/)).toBeVisible();
    await page.getByLabel("Giá trị nhỏ nhất").fill("1.5");
    await save();
    await expect(page.getByText(/phải là số nguyên/)).toBeVisible();
    await page.getByLabel("Giá trị nhỏ nhất").fill("1");
    await save();
    await expect(page.getByRole("heading", { name: "Số lượng" })).toBeVisible();
    await add();
    await fill("v0", "Trùng pin", "boolean", "write");
    await save();
    await expect(page.getByText("Virtual Pin này đã được dùng trên thiết bị.")).toBeVisible();
    await page.getByLabel("Virtual Pin").fill("V1");
    await page.getByLabel("Tên kênh").fill("Relay");
    await save();
    await expect(page.getByRole("heading", { name: "Relay" })).toBeVisible();
    await add();
    await fill("V2", "Thông báo", "string", "read");
    await save();
    await expect(page.getByRole("heading", { name: "Thông báo" })).toBeVisible();
    await add();
    await fill("V255", "Cảm biến", "number", "read");
    await save();
    await expect(page.getByRole("heading", { name: "Cảm biến" })).toBeVisible();

    const list = await api<{ virtualPin: string; dataType: string; direction: string }[]>("GET", streams, 200);
    expect(list.map(({ virtualPin, dataType, direction }) => [virtualPin, dataType, direction])).toEqual([
      ["V0", "integer", "bidirectional"], ["V1", "boolean", "output"],
      ["V2", "string", "input"], ["V255", "float", "input"],
    ]);
    expect((await foreign.request.post("/api/ichi-iot/guest/session", { headers })).status()).toBe(201);
    expect((await foreign.request.get("/api/ichi-iot" + streams + "/V255")).status()).toBe(404);
    expect((await foreign.request.patch("/api/ichi-iot" + streams + "/V255", { headers, data: { name: "Foreign" } })).status()).toBe(404);
    expect((await foreign.request.delete("/api/ichi-iot" + streams + "/V255", { headers })).status()).toBe(404);

    const boardId = crypto.randomUUID();
    const gauge = { id: crypto.randomUUID(), type: "gauge", deviceId, channelId: "V255",
      config: { title: "Đồng hồ FE06" }, layout: { x: 0, y: 0, w: 4, h: 3 } };
    const chart = { ...gauge, id: crypto.randomUUID(), type: "line-chart",
      config: { title: "Biểu đồ FE06" }, layout: { x: 4, y: 0, w: 4, h: 3 } };
    const dashboard = { id: boardId, name: "FE06 " + suffix, deviceId, layouts: {}, widgets: [gauge, chart] };
    await api("POST", "/dashboards", 400, { ...dashboard, widgets: [{ ...gauge, channelId: "V1" }] });
    await api("POST", "/dashboards", 404, { ...dashboard, widgets: [{ ...gauge, channelId: "V3" }] });
    await api("POST", "/dashboards", 201, dashboard);
    dashboardPath = "/dashboards/" + boardId;
    await dashboardPage.goto("/iot" + dashboardPath);
    await expect(dashboardPage.getByRole("status", { name: "Trạng thái Ichi IoT" })).toContainText("Realtime · Đã kết nối");
    const { token } = await api<{ token: string }>("POST", devicePath + "/token", 201);
    simulator = spawn(process.execPath, ["scripts/simulate-esp32.js"], {
      cwd: process.env.KIDO_E2E_ICHI_BACKEND_DIR ?? resolve("../blockly_be/services/ichi-iot"),
      windowsHide: true, stdio: "ignore",
      env: { ...process.env, ICHI_MQTT_URL: process.env.KIDO_E2E_ICHI_MQTT_URL,
        ICHI_SIMULATOR_DEVICE_ID: deviceId, ICHI_SIMULATOR_TOKEN: token,
        ICHI_SIMULATOR_PIN: "V255", ICHI_SIMULATOR_MESSAGES: "1", ICHI_SIMULATOR_LISTEN_MS: "0" },
    });
    const closed = once(simulator, "close");
    await expect(dashboardPage.locator('meter[aria-label="Đồng hồ FE06"]')).toBeVisible({ timeout: 8000 });
    await expect(dashboardPage.getByLabel("Biểu đồ Biểu đồ FE06")).toBeVisible();
    expect(await closed).toEqual([0, null]);
    const pin = page.locator("li").filter({ has: page.getByRole("heading", { name: "Cảm biến", exact: true }) });
    await expect(pin).toContainText(/Chỉ đọc · \d/);

    await pin.getByRole("button", { name: "Sửa kênh" }).click();
    await expect(page.getByLabel("Virtual Pin")).toHaveValue("V255");
    await page.getByLabel("Kiểu dữ liệu").selectOption("string");
    await save();
    await expect(dashboardPage.getByText(/không tương thích với tiện ích/)).toHaveCount(2);
    await expect(pin).toContainText("Chưa có dữ liệu");
    page.once("dialog", (dialog) => dialog.accept());
    await pin.getByRole("button", { name: "Xóa kênh" }).click();
    await expect(dashboardPage.getByText("Kênh không khả dụng.")).toHaveCount(2);
    await add();
    await fill("V255", "Cảm biến mới", "number", "read");
    await save();
    await expect(dashboardPage.getByRole("heading", { name: "Đồng hồ FE06" })).toBeVisible();
    await expect(dashboardPage.getByText("Kênh không khả dụng.")).toHaveCount(0);
    await expect(dashboardPage.getByLabel("Biểu đồ Biểu đồ FE06")).toHaveCount(0);
    await dashboardPage.getByRole("link", { name: "Chế độ chỉnh sửa" }).click();
    await dashboardPage.getByRole("button", { name: "Sửa tiện ích" }).first().click();
    await expect(dashboardPage.getByRole("option", { name: "V255 · Cảm biến mới" })).toBeAttached();
  } finally {
    if (simulator && simulator.exitCode === null) simulator.kill();
    await foreign.close();
    await dashboardPage.close();
    if (dashboardPath) await api("DELETE", dashboardPath, 204);
    if (devicePath) await api("DELETE", devicePath, 204);
    await api("DELETE", "/guest/session", 204);
  }
});
