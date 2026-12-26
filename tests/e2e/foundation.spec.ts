import { expect, test } from "@playwright/test";

test("menu chính và các trang chi tiết", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Xưởng sáng tạo robot của em" })).toBeVisible();
  const activities = page.getByRole("navigation", { name: "Hoạt động STEM" });
  const menu = page.getByRole("button", { name: "Mở điều hướng" });
  const nav = page.getByRole("dialog", { name: "Menu điều hướng" });
  const hiddenLabels = ["Điều khiển robot", "Mô phỏng", "Thiết bị"];
  const shortcuts = page.getByRole("navigation", { name: "Lối tắt" });
  await expect(shortcuts.getByRole("link")).toHaveText(["Trang chủ", "Dự án", "Ichi IoT Dashboard", "Mẫu dự án"]);
  for (const label of hiddenLabels) {
    await expect(activities.getByRole("link", { name: label, exact: true })).toHaveCount(0);
  }
  await menu.click();
  for (const label of hiddenLabels) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  for (const label of ["Dự án", "Ichi IoT Dashboard", "Mẫu dự án", "Bo mạch", "Tiện ích mở rộng", "Cài đặt"]) {
    await activities.getByRole("link", { name: label, exact: true }).click();
    await expect(page.getByRole("heading", { name: label, level: 1 })).toBeVisible();
    if (label === "Bo mạch") {
      await expect(page.getByRole("heading", { name: "Yolo:Bit", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Yolo:Bit Rover", exact: true })).toHaveCount(0);
    }
    await menu.click();
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Trang chủ", exact: true }).click();
  }
  for (const url of ["/robot-control", "/simulator", "/devices/esp32-002", "/iot/demo-smart-home"]) {
    const response = await page.goto(url);
    if (response) expect(response.ok()).toBe(true);
    await expect(page).toHaveURL(url);
    await expect(page.locator("main h1")).toBeVisible();
  }
});

test("Ichi IoT giữ chế độ demo trong dashboard và các trang thiết bị", async ({ page }) => {
  await page.goto("/iot");
  await expect(page.getByText("Guest / Demo", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Điều hướng Ichi IoT" });
  await expect(nav.getByRole("link", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Dashboard" }).click();
  await page.locator('a[href="/iot/dashboards/demo-smart-home"]').click();
  await expect(page.getByRole("switch", { name: "Đèn phòng" })).toBeVisible();
  await page.getByRole("link", { name: "Chế độ chỉnh sửa" }).click();
  await expect(page).toHaveURL("/iot/dashboards/demo-smart-home/edit");
  await expect(page.getByRole("button", { name: "Thêm tiện ích" })).toBeVisible();
  const view = page.getByRole("link", { name: "Chế độ xem" });
  await view.click();
  await expect(view).toHaveAttribute("aria-current", "page");
  const light = page.getByRole("switch", { name: "Đèn phòng" });
  await light.click();
  await expect(page.getByText("Đã nhận ACK. Phản hồi mô phỏng.")).toBeVisible();

  await nav.getByRole("link", { name: "Thiết bị" }).click();
  await page.locator('a[href="/iot/devices/esp32-002"]').click();
  await page.getByRole("button", { name: "Lấy mẫu dữ liệu" }).click();
  const deviceNav = page.getByRole("navigation", { name: "Điều hướng chi tiết thiết bị" });
  await deviceNav.getByRole("link", { name: "Datastream" }).click();
  await expect(page.getByRole("heading", { name: "Datastream demo" })).toBeVisible();
  await expect(page.getByText("V3 · Pin mẫu")).toBeVisible();
  await deviceNav.getByRole("link", { name: "Lịch sử dữ liệu" }).click();
  await expect(page.getByRole("heading", { name: "Lịch sử dữ liệu mô phỏng" })).toBeVisible();
  await expect(page.getByText("Chưa có mẫu dữ liệu.")).toHaveCount(0);
  await deviceNav.getByRole("link", { name: "Nhật ký lệnh" }).click();
  await expect(page.getByRole("heading", { name: "Nhật ký lệnh mô phỏng" })).toBeVisible();
  await expect(page.getByText(/Đèn LED · Bật · Đã xác nhận/)).toBeVisible();
});

for (const width of [1440, 768, 390]) {
  test(`Ichi IoT nằm gọn trong màn hình rộng ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const tile = page.getByRole("navigation", { name: "Hoạt động STEM" }).getByRole("link", { name: "Ichi IoT Dashboard" });
    await expect(tile).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await tile.click();
    await expect(page.getByRole("heading", { name: "Ichi IoT Dashboard" })).toBeVisible();
    await page.locator('a[href="/iot/dashboards/demo-smart-home"]').click();
    await expect(page.getByRole("switch", { name: "Đèn phòng" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.goto("/iot/devices/esp32-002/datastreams");
    await expect(page.getByRole("heading", { name: "Datastream demo" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("menu và giao diện sáng tối trên màn hình hẹp", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const tile = page.getByRole("navigation", { name: "Hoạt động STEM" }).getByRole("link", { name: "Bo mạch", exact: true });
  const bounds = (await tile.boundingBox())!;
  expect(Math.abs(bounds.width - bounds.height)).toBeLessThan(2);
  const menu = page.getByRole("button", { name: "Mở điều hướng" });
  await menu.click();
  const drawer = page.getByRole("dialog", { name: "Menu điều hướng" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Ichi IoT Dashboard" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await drawer.getByRole("link", { name: "Cài đặt" }).click();
  await expect(drawer).toBeHidden();
  await page.getByText("Tối", { exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Tối" })).toBeChecked();
  await page.getByRole("button", { name: "Bật giao diện sáng" }).click();
  await expect(page.getByRole("radio", { name: "Sáng" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByText("Theo hệ thống", { exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
});

test("tạo dự án nhanh từ trang chủ và mở lại ô dự án gần đây", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Tạo dự án", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Dự án mới" });
  await dialog.getByLabel("Tên dự án").fill("Robot khám phá");
  await dialog.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await expect(page.getByRole("heading", { name: "Robot khám phá" })).toBeVisible();
  const editorUrl = page.url();
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Mở Ichi IoT Dashboard (tab mới)" }).click();
  const dashboard = await popupPromise;
  await expect(dashboard).toHaveURL("/iot");
  await expect(dashboard.getByText("Guest / Demo", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(editorUrl);
  await expect(page.getByRole("heading", { name: "Robot khám phá" })).toBeVisible();
  await dashboard.close();
  await page.getByRole("link", { name: "Quay lại" }).click();
  await page.getByRole("region", { name: "Dự án gần đây" }).getByRole("link", { name: /Robot khám phá/ }).click();
  await expect(page.getByRole("heading", { name: "Robot khám phá" })).toBeVisible();
  await page.goto(new URL(page.url()).pathname);
  await page.getByRole("link", { name: "Quay lại" }).click();
  await expect(page.getByRole("heading", { name: "Dự án", exact: true })).toBeVisible();
});

test("IndexedDB tạo đủ sáu kho", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("complementary").getByRole("status")).toHaveText("Lưu trữ cục bộ sẵn sàng");
  const schema = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kido-code-studio");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const schema = { version: database.version, stores: Array.from(database.objectStoreNames) };
    database.close();
    return schema;
  });
  expect(schema).toEqual({ version: 1, stores: ["commands", "dashboards", "devices", "projects", "settings", "telemetry"] });
});
