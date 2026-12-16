import { expect, test } from "@playwright/test";

test("xác minh profile ESP32 qua Web Serial trước khi báo đã kết nối", async ({ page }) => {
  await page.addInitScript(() => {
    let profile = 2;
    const port = new EventTarget();
    Object.assign(port, {
      async open({ baudRate }: { baudRate: number }) {
        if (baudRate !== 115200) throw new Error("Unexpected baud rate");
        let input: ReadableStreamDefaultController<Uint8Array>;
        Object.assign(port, {
          readable: new ReadableStream<Uint8Array>({ start(controller) { input = controller; } }),
          writable: new WritableStream<Uint8Array>({
            write(bytes) {
              const request = /^\nKIDO\/1 PING ([0-9a-f]{32})\n$/.exec(new TextDecoder().decode(bytes));
              if (!request) throw new Error("Unexpected USB request");
              const encoder = new TextEncoder();
              input.enqueue(encoder.encode("boot log\r\nKIDO/1 PONG "));
              input.enqueue(encoder.encode(`${request[1]} ${profile}\r\n`));
            },
          }),
        });
      },
      async close() { profile = 1; },
    });
    Object.defineProperty(navigator, "serial", { value: { async requestPort() {
      if (!navigator.userActivation.isActive) throw new Error("Missing user activation");
      return port;
    } } });
  });

  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "ESP32 DevKit V1", exact: true }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("USB ESP32");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  const connect = page.getByRole("button", { name: "Kết nối thiết bị", exact: true });
  const connected = page.getByRole("button", { name: "Đã kết nối", exact: true });
  const usb = page.getByRole("button", { name: "USB KIDO-ESP32", exact: true });
  await connect.click();
  await usb.click();
  await expect(page.getByText("Bo USB không khớp với bo mạch đã chọn trong dự án.")).toBeVisible();
  await expect(connected).toHaveCount(0);

  await connect.click();
  await usb.click();
  await expect(connected).toBeVisible();
  await expect(page.getByText("Đã nhận PONG từ bo ESP32 qua USB.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Chạy khối", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Nạp chương trình", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Gửi PING", exact: true }).click();
  await expect(page.getByRole("log").getByText("Đã nhận PONG từ bo ESP32 qua USB.")).toHaveCount(2);
  await expect(page.getByRole("log")).not.toContainText("KIDO/1 PING");
  await connected.click();
  await expect(connect).toBeVisible();
});
