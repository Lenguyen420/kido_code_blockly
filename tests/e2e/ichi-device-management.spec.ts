import { createRequire } from "node:module";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test.skip(!process.env.KIDO_E2E_ICHI_URL, "Requires an isolated Ichi backend with Guest and MQTT provisioning.");

test("Device CRUD, search, filters, token lifecycle and delete retry", async ({ page }) => {
  test.setTimeout(75_000);
  const name = "FE05 ESP32 " + crypto.randomUUID().slice(0, 8);
  const version = "x".repeat(64);
  await page.goto("/iot/devices");
  await page.getByRole("button", { name: "Thêm thiết bị" }).click();
  await page.getByLabel("Tên thiết bị").fill(name);
  await page.getByLabel("Bo mạch").selectOption("esp32-c3");
  await page.getByLabel("Phiên bản firmware").fill(version);
  await page.getByRole("button", { name: "Lưu thiết bị" }).click();

  const search = page.getByRole("textbox", { name: "Tìm thiết bị" });
  const status = page.getByLabel("Lọc trạng thái");
  const link = page.getByRole("link", { name, exact: true });
  await expect(link).toBeVisible();
  await search.fill("no match " + name);
  await expect(page.getByText("Không có thiết bị phù hợp.")).toBeVisible();
  await search.fill(name.slice(-8));
  await expect(link).toBeVisible();
  await status.selectOption("online");
  await expect(link).toHaveCount(0);
  await status.selectOption("offline");
  await expect(link).toBeVisible();
  await page.getByRole("button", { name: "Sửa thiết bị" }).click();
  await expect(page.getByLabel("Phiên bản firmware")).toHaveValue(version);
  const renamed = "Đã sửa " + name;
  await page.getByLabel("Tên thiết bị").fill(renamed);
  await page.getByRole("button", { name: "Lưu thiết bị" }).click();
  const edited = page.getByRole("link", { name: renamed, exact: true });
  const href = await edited.getAttribute("href");
  await edited.click();

  const issue = page.getByRole("button", { name: "Cấp token", exact: true });
  const rotate = page.getByRole("button", { name: "Đổi token", exact: true });
  const revoke = page.getByRole("button", { name: "Thu hồi token", exact: true });
  await expect(issue).toBeEnabled();
  await expect(rotate).toBeDisabled();
  await issue.click();
  const secret = page.locator("code").last();
  await expect(secret).toBeVisible();
  const first = await secret.textContent();
  await expect(issue).toBeDisabled();
  await expect(rotate).toBeEnabled();
  page.once("dialog", (dialog) => dialog.accept());
  await rotate.click();
  await expect(secret).toBeVisible();
  expect((await secret.textContent()) !== first).toBe(true);
  await page.reload();
  await expect(rotate).toBeEnabled();
  await expect(page.locator("code")).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await revoke.click();
  await expect(issue).toBeEnabled();
  await expect(rotate).toBeDisabled();

  await page.getByRole("navigation", { name: "Điều hướng Ichi IoT" }).getByRole("link", { name: "Thiết bị", exact: true }).click();
  const id = href!.split("/").at(-1)!;
  const mongoUri = process.env.KIDO_E2E_ICHI_MONGO_URI;
  await page.route("**/api/ichi-iot/devices/" + id, async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    if (mongoUri) {
      // Stop after the tombstone write in the isolated device database, before resource cleanup.
      const require = createRequire(resolve(process.env.KIDO_E2E_ICHI_BACKEND_DIR ?? "../blockly_be/services/ichi-iot", "package.json"));
      const uri = new URL(mongoUri);
      expect(uri.hostname).toBe("127.0.0.1");
      expect(uri.pathname).toBe("/ichi_e2e_test");
      const client = await new (require("mongoose").mongo.MongoClient)(mongoUri).connect();
      try {
        const result = await client.db().collection("ichi_devices").updateOne({ deviceId: id, deletedAt: null },
          { $set: { deletedAt: new Date(), mqttRevocationPending: true } });
        expect(result.modifiedCount).toBe(1);
      } finally { await client.close(); }
    } else {
      const response = await route.fetch();
      expect(response.status()).toBe(204);
    }
    await route.fulfill({ status: 503, json: { message: "Test interrupted the initial delete response." } });
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Xóa thiết bị" }).click();
  const retry = page.getByRole("button", { name: "Thử xóa lại " + renamed });
  await expect(retry).toBeVisible();
  await page.unroute("**/api/ichi-iot/devices/" + id);
  if (mongoUri) {
    await page.reload();
    await expect(edited).toHaveCount(0);
    await expect(retry).toBeVisible();
  }
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(edited).toHaveCount(0);
  if (mongoUri) {
    await page.reload();
    await expect(page.getByText("Không có thiết bị phù hợp.")).toBeVisible();
    await expect(retry).toHaveCount(0);
  }
});
