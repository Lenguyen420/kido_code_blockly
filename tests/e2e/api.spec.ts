import { expect, test } from "@playwright/test";

const api = process.env.KIDO_E2E_API_URL;
test.skip(!api, "Chạy với một backend kiểm thử riêng bằng KIDO_E2E_API_URL.");

test("frontend lưu dự án và điều khiển IoT qua API", async ({ page, request }) => {
  test.setTimeout(90_000);
  const suffix = crypto.randomUUID().slice(0, 8);
  const projectName = "API Blockly " + suffix;
  const deviceName = "API Thiết bị " + suffix;
  const dashboardName = "API IoT " + suffix;
  const records: string[] = [];

  function created(resource: string) {
    return page.waitForResponse((response) =>
      response.url() === `${api}/${resource}` && response.request().method() === "POST" && response.status() === 201,
    ).then(async (response) => {
      const { data } = await response.json() as { data: { id: string } };
      records.unshift(`${resource}/${data.id}`);
      return data.id;
    });
  }

  try {
    await page.goto("/templates");
    await expect(page.getByRole("heading", { name: "Đèn LED nhấp nháy" })).toBeVisible();

    await page.goto("/projects");
    await page.getByRole("button", { name: "Tạo dự án", exact: true }).click();
    await page.getByLabel("Tên dự án").fill(projectName);
    const project = created("projects");
    await page.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
    const projectId = await project;
    await expect(page.getByRole("heading", { name: projectName })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByRole("heading", { name: projectName })).toBeVisible();
    const stored = await request.get(`${api}/projects/${projectId}`);
    expect((await stored.json()).data).toMatchObject({ name: projectName, schemaVersion: 1 });

    await page.goto("/devices");
    await page.getByRole("button", { name: "Thêm thiết bị" }).click();
    await page.getByLabel("Tên thiết bị").fill(deviceName);
    const device = created("devices");
    await page.getByRole("button", { name: "Lưu thiết bị" }).click();
    const deviceId = await device;
    await page.getByRole("link", { name: deviceName }).click();
    await page.getByRole("button", { name: "Thêm kênh" }).click();
    await page.getByLabel("Tên kênh").fill("Đèn API");
    await page.getByLabel("Kiểu dữ liệu").selectOption("boolean");
    await page.getByRole("button", { name: "Lưu kênh" }).click();
    await page.getByRole("button", { name: "Chuyển trực tuyến" }).click();
    await page.getByRole("button", { name: "Gửi lệnh" }).click();
    await expect(page.getByText("Đã nhận ACK.")).toBeVisible();
    await page.getByRole("button", { name: "Lấy mẫu dữ liệu" }).click();
    const historyResponse = await request.get(`${api}/devices/${deviceId}/history`);
    const { data: history } = await historyResponse.json();
    expect(history.commands[0].ack).toMatchObject({ status: "ack", reportedValue: true });
    expect(history.telemetry[0]).toMatchObject({ value: true });

    await page.goto("/iot");
    await page.getByRole("button", { name: "Tạo bảng điều khiển" }).click();
    await page.getByLabel("Tên bảng điều khiển").fill(dashboardName);
    await page.getByLabel("Thiết bị chính").selectOption(deviceId);
    const dashboard = created("dashboards");
    await page.getByRole("button", { name: "Lưu bảng" }).click();
    const dashboardId = await dashboard;
    await expect(page.getByRole("heading", { name: dashboardName })).toBeVisible();
    const savedDashboard = await request.get(`${api}/dashboards/${dashboardId}`);
    expect((await savedDashboard.json()).data).toMatchObject({ name: dashboardName, deviceId });
  } finally {
    for (const record of records) await request.delete(`${api}/${record}`);
  }
});
