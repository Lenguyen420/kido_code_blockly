import { expect, test } from "@playwright/test";

test("menu chính và các trang chi tiết", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Xưởng sáng tạo robot của em" })).toBeVisible();
  const activities = page.getByRole("navigation", { name: "Hoạt động STEM" });
  const menu = page.getByRole("button", { name: "Mở điều hướng" });
  const nav = page.getByRole("dialog", { name: "Menu điều hướng" });
  const hiddenLabels = ["Điều khiển robot", "Mô phỏng", "Thiết bị", "Bảng điều khiển IoT"];
  for (const label of hiddenLabels) {
    await expect(activities.getByRole("link", { name: label, exact: true })).toHaveCount(0);
  }
  await menu.click();
  for (const label of hiddenLabels) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  for (const label of ["Dự án", "Mẫu dự án", "Bo mạch", "Tiện ích mở rộng", "Cài đặt"]) {
    await activities.getByRole("link", { name: label, exact: true }).click();
    await expect(page.getByRole("heading", { name: label, level: 1 })).toBeVisible();
    if (label === "Bo mạch") {
      const rover = page.getByRole("img", { name: "Yolo:Bit Rover", exact: true });
      await expect(rover).toHaveAttribute("src", "/boards/yolobit-rover.webp");
      await expect.poll(() => rover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    }
    await menu.click();
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Trang chủ", exact: true }).click();
  }
  for (const url of ["/robot-control", "/simulator", "/devices/esp32-002", "/iot/demo-smart-home"]) {
    expect((await page.goto(url))?.ok()).toBe(true);
  }
});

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
