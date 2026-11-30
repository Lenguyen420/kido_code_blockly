import { expect, test } from "@playwright/test";

test("lưu vị trí và kích thước tiện ích riêng theo độ rộng", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/iot/demo-smart-home");
  await page.getByRole("button", { name: "Chế độ chỉnh sửa" }).click();
  const humidity = page.locator(".react-grid-item").filter({ has: page.getByRole("heading", { name: "Độ ẩm", exact: true }) });
  await expect(humidity).toBeVisible();
  const initial = await humidity.boundingBox();
  const grip = humidity.locator(".widget-drag");
  await grip.hover();
  const handle = await grip.boundingBox();
  expect(handle).toBeTruthy();
  await page.mouse.move(handle!.x + 35, handle!.y + 12);
  await page.mouse.down();
  await page.mouse.move(handle!.x + 35, handle!.y + 470, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await humidity.boundingBox())!.y).toBeGreaterThan(initial!.y + 100);

  const resize = humidity.locator(".react-resizable-handle-se");
  await resize.scrollIntoViewIfNeeded();
  await resize.hover();
  const corner = await resize.boundingBox();
  expect(corner).toBeTruthy();
  await page.mouse.move(corner!.x + corner!.width / 2, corner!.y + corner!.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner!.x + corner!.width / 2, corner!.y + corner!.height / 2 + 80, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await humidity.boundingBox())!.height).toBeGreaterThan(initial!.height + 35);
  await expect.poll(() => page.evaluate(async () => {
    return new Promise<number>((resolve, reject) => {
      const open = indexedDB.open("kido-code-studio");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const req = db.transaction("dashboards").objectStore("dashboards").get("demo-smart-home");
        req.onerror = () => { db.close(); reject(req.error); };
        req.onsuccess = () => { db.close(); resolve(req.result.layouts.lg?.["demo-widget-1"]?.h ?? 0); };
      };
    });
  })).toBeGreaterThan(3);
  await page.reload();
  await expect.poll(async () => (await humidity.boundingBox())?.height ?? 0).toBeGreaterThan(initial!.height + 35);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect.poll(async () => (await humidity.boundingBox())?.height ?? 0).toBeLessThan(initial!.height + 35);
});

test("khôi phục dữ liệu đã sao lưu qua giao diện cài đặt", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Giảm chuyển động giao diện").check();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất bản sao lưu" }).click();
  const download = await file;
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  await page.getByLabel("Giảm chuyển động giao diện").uncheck();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Tệp sao lưu").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.concat(chunks) });
  await expect(page.getByText("Đã khôi phục dữ liệu.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Giảm chuyển động giao diện")).toBeChecked();
});
