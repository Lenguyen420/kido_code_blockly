import { expect, test } from "@playwright/test";

test.skip(!process.env.KIDO_E2E_ICHI_URL, "Cần Ichi IoT Backend kiểm thử có Guest Session và MQTT.");

test("Phiên khách Ichi lưu thiết bị, Datastream và Dashboard riêng theo trình duyệt", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const name = "Guest ESP32 " + crypto.randomUUID().slice(0, 8);
  const second = await browser.newContext({ baseURL: baseURL });
  try {
    await page.goto("/iot/devices");
    await expect(page.getByRole("button", { name: "IoT thật" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Thêm thiết bị" }).click();
    await page.getByLabel("Tên thiết bị").fill(name);
    await page.getByLabel("Bo mạch").selectOption("esp32-c3");
    await page.getByRole("button", { name: "Lưu thiết bị" }).click();
    const link = page.getByRole("link", { name });
    await expect(link).toBeVisible();
    const devicePath = (await link.getAttribute("href"))!;
    const deviceId = devicePath.split("/").at(-1)!;
    await link.click();
    await expect(page.getByText("ESP32-C3 · Ngoại tuyến · IoT thật")).toBeVisible();

    await page.getByRole("button", { name: "Cấp token" }).click();
    await expect(page.getByText("Token chỉ hiển thị", { exact: false })).toBeVisible();
    const token = await page.locator("code").last().textContent();
    expect(token?.length).toBeGreaterThanOrEqual(32);
    await page.getByRole("button", { name: "Ẩn token" }).click();
    await expect(page.locator("code")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Lấy mẫu dữ liệu" })).toHaveCount(0);
    await page.getByRole("link", { name: "Datastream" }).click();
    await page.getByRole("button", { name: "Thêm kênh" }).click();
    await page.getByLabel("Virtual Pin").fill("V0");
    await page.getByLabel("Tên kênh").fill("Relay");
    await page.getByLabel("Kiểu dữ liệu").selectOption("boolean");
    await page.getByRole("button", { name: "Lưu kênh" }).click();
    await expect(page.getByRole("heading", { name: "Relay" })).toBeVisible();

    const local = await page.evaluate(() => JSON.stringify(localStorage));
    expect(local.includes(token!)).toBe(false);
    expect(await page.evaluate(() => document.cookie.includes("ichi_guest_"))).toBe(false);
    const cookies = (await page.context().cookies()).filter((item) => item.name.includes("ichi_guest_"));
    expect(cookies).toHaveLength(2);
    expect(cookies.every((item) => item.httpOnly && item.sameSite === "Strict")).toBe(true);

    await page.getByRole("navigation", { name: "Điều hướng Ichi IoT" }).getByRole("link", { name: "Dashboard" }).click();
    await page.getByRole("button", { name: "Tạo bảng điều khiển" }).click();
    await page.getByLabel("Tên bảng điều khiển").fill("Dashboard của " + name);
    await page.getByLabel("Thiết bị chính").selectOption(deviceId);
    await page.getByRole("button", { name: "Lưu bảng" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard của " + name })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard của " + name })).toBeVisible();

    const other = await second.newPage();
    await other.goto(devicePath);
    await expect(other.getByText("Thiết bị này không tồn tại.")).toBeVisible();
    await page.getByRole("button", { name: "Phiên khách" }).click();
    await page.getByRole("button", { name: "Tạo mã khôi phục" }).click();
    const recovery = page.locator("code");
    await expect(recovery).toHaveText(/^guest:/);
    await other.getByRole("button", { name: "Phiên khách" }).click();
    await other.getByLabel("Mã khôi phục").fill((await recovery.textContent())!);
    other.once("dialog", (dialog) => dialog.accept());
    await other.getByRole("button", { name: "Khôi phục phiên" }).click();
    await expect(other.getByRole("heading", { name })).toBeVisible();

    await other.getByRole("button", { name: "Demo", exact: true }).click();
    await expect(other.getByText("Thiết bị này không tồn tại.")).toBeVisible();
    await other.getByRole("button", { name: "IoT thật" }).click();
    await expect(other.getByRole("heading", { name })).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Phiên khách đã hết hạn/)).toBeVisible();
  } finally {
    await second.close();
  }
});
