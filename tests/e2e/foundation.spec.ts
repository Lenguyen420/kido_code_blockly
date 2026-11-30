import { expect, test } from "@playwright/test";

test("menu chính và các trang chi tiết", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Bắt đầu với/ })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
  for (const label of ["Dự án", "Mẫu dự án", "Bo mạch", "Mô phỏng", "Thiết bị", "Bảng điều khiển IoT", "Điều khiển robot", "Tiện ích mở rộng", "Cài đặt"]) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(page.getByRole("heading", { name: label, level: 1 })).toBeVisible();
    await expect(link).toHaveAttribute("aria-current", "page");
  }
  for (const [url, label] of [["/devices/esp32-002", "Thiết bị"], ["/iot/demo-smart-home", "Bảng điều khiển IoT"]]) {
    expect((await page.goto(url))?.ok()).toBe(true);
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
  }
});

test("menu và giao diện sáng tối trên màn hình hẹp", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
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
