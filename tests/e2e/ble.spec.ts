import { expect, test } from "@playwright/test";

test("xác minh BLE ESP32-C3 từ PONG trước khi báo đã kết nối", async ({ page }) => {
  await page.addInitScript(() => {
    const device = new EventTarget();
    const notify = Object.assign(new EventTarget(), {
      value: undefined as DataView | undefined,
      async startNotifications() { return this; },
    });
    let part = 0;
    const nonce = new Uint8Array(17);
    let validProfile = false;
    const receive = {
      async writeValueWithResponse(bytes: Uint8Array) {
        if (bytes.length > 20 || bytes[0] !== 1 || bytes[1] !== 1) throw new Error("Invalid GATT write");
        const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const offset = header.getUint16(6, true);
        if (offset !== part) throw new Error("Invalid write order");
        nonce.set(bytes.subarray(8), offset);
        part += bytes.length - 8;
        if (part !== 16) return;
        part = 0;
        nonce[16] = validProfile ? 3 : 2;
        validProfile = true;
        for (const position of [0, 12]) {
          const data = nonce.subarray(position, position + 12);
          const frame = Uint8Array.from([1, 2, bytes[2], bytes[3], 17, 0, position, 0, ...data]);
          notify.value = new DataView(frame.buffer);
          notify.dispatchEvent(new Event("characteristicvaluechanged"));
        }
      },
    };
    Object.assign(device, {
      name: "KIDO-ESP32",
      gatt: {
        connected: false,
        async connect() { this.connected = true; return this; },
        disconnect() { this.connected = false; part = 0; },
        async getPrimaryService() { return { getCharacteristic: async (uuid: string) => uuid.startsWith("7da10002") ? receive : notify }; },
      },
    });
    Object.defineProperty(navigator, "bluetooth", { value: { async requestDevice(options: { filters: { services: string[] }[] }) {
      if (!navigator.userActivation.isActive || options.filters[0].services[0] !== "7da10001-4db8-4662-b149-2f6bec462f7e") throw new Error("Invalid BLE chooser");
      return device;
    } } });
  });
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "ESP32-C3", exact: true }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("BLE C3");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  const connect = page.getByRole("button", { name: "Kết nối thiết bị", exact: true });
  const connected = page.getByRole("button", { name: "Đã kết nối", exact: true });
  const dialog = page.getByRole("dialog", { name: "Kết nối thiết bị" });
  await connect.click();
  await expect(dialog.getByRole("button", { name: /WiFi/ })).toBeDisabled();
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(page.getByText("Bo BLE không khớp với bo mạch đã chọn trong dự án.")).toBeVisible();
  await expect(connected).toHaveCount(0);
  await connect.click();
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(page.getByText("Đã nhận PONG từ KIDO-ESP32.")).toBeVisible();
  await expect(connected).toBeVisible();
  const log = page.getByRole("region", { name: "Thiết bị thật" }).locator("pre");
  await expect(log).toContainText(/TX\s+01 01/);
  await expect(log).toContainText(/RX\s+01 02/);
  await expect(page.getByRole("button", { name: "Chạy khối", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Gửi PING" }).click();
  await expect(page.getByText("Đã nhận PONG từ bo ESP32.")).toBeVisible();
  await connected.click();
  await expect(connect).toBeVisible();
  await expect(page.getByText("Đã ngắt kết nối Bluetooth.")).toBeVisible();
});

test("xác minh BLE Rover tự động rồi chạy và dừng Blockly trên thiết bị", async ({ page }) => {
  await page.addInitScript(() => {
    const service = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
    const receiveUuid = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
    const notifyUuid = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
    const device = new EventTarget();
    const notify = Object.assign(new EventTarget(), {
      value: undefined as DataView | undefined,
      async startNotifications() { return this; },
    });
    let command = "";
    let behavior = "echo";
    let cancelChooser = false;
    let missingUart = false;
    let ohstemSession = false;
    let roverLibrary = false;
    let runCount = 0;
    const emit = (text: string) => {
      const bytes = new TextEncoder().encode(text);
      for (let offset = 0; offset < bytes.length; offset += 7) {
        notify.value = new DataView(bytes.slice(offset, offset + 7).buffer);
        notify.dispatchEvent(new Event("characteristicvaluechanged"));
      }
    };
    const receive = {
      async writeValueWithResponse(data: Uint8Array) {
        const text = new TextDecoder().decode(data);
        if (data.length > 20 || /[\x01\x04]/.test(text)) throw new Error("Unexpected Raw REPL write");
        if (text === "\x12") {
          if (ohstemSession) throw new Error("OhStem REPL session already open");
          ohstemSession = true;
          return;
        }
        if (text === "\x13") {
          if (!ohstemSession) throw new Error("OhStem REPL session already closed");
          ohstemSession = false;
          return;
        }
        if (text === "\x03") {
          command = "";
          emit("KeyboardInterrupt\r\n>>> ");
          return;
        }
        if (text === "\x02") {
          command = "";
          emit("\r\nMicroPython\r\n>>> ");
          return;
        }
        command += text;
        if (!command.endsWith("\r")) return;
        if (!ohstemSession) {
          command = "";
          return;
        }
        emit(command + "\n");
        if (command === "print(123456)\r") {
          if (text !== command) throw new Error("Single-line command must fit into one write");
          if (behavior === "ready") emit("123456\r\n");
        } else {
          const match = /^exec\((.*)\)\r$/.exec(command);
          if (!match) throw new Error("Unexpected BLE program");
          const source = JSON.parse(match[1]);
          if (source === 'from rover import rover\nassert callable(rover.forward) and callable(rover.stop), "Rover API"\nprint(dir(rover))') {
            emit(roverLibrary ? "['forward', 'stop', 'turn_left']\r\n>>> " : "ImportError: no module named 'rover'\r\n>>> ");
            command = "";
            return;
          }
          const marker = /\nprint\("(KIDO_[a-f0-9-]+)"\)\n$/.exec(source);
          if (marker && source.startsWith("from rover import *\nrover.stop()\n")) {
            emit(marker[1] + "\r\n>>> ");
            command = "";
            return;
          }
          if (marker && source.includes("rover.forward(30)") && source.includes("finally:\n    rover.stop()")) {
            runCount++;
            emit("RUN\r\n");
            if (runCount === 2) emit(marker[1] + "\r\n>>> ");
            command = "";
            return;
          }
          if (source !== 'import time\nprint("KIDO_START")\ntime.sleep_ms(500)\nprint("KIDO_END")') {
            throw new Error("Unexpected BLE program");
          }
          emit("KIDO_START\r\n");
          setTimeout(() => { if (gatt.connected) emit("KIDO_END\r\n>>> "); }, 500);
          command = "";
          return;
        }
        emit(">>> ");
        command = "";
      },
    };
    const gatt = {
      connected: false,
      async connect() { this.connected = true; return this; },
      disconnect() { this.connected = false; command = ""; ohstemSession = false; },
      async getPrimaryService(uuid: string) {
        if (uuid !== service) throw new Error("Unexpected Rover service");
        if (missingUart) {
          missingUart = false;
          throw new DOMException("Unavailable", "NotFoundError");
        }
        return { getCharacteristic: async (uuid: string) => {
          if (uuid === receiveUuid) return receive;
          if (uuid === notifyUuid) return notify;
          throw new Error("Unexpected Rover characteristic");
        } };
      },
    };
    Object.assign(device, { name: "ohstem-yolobit-test", gatt });
    window.addEventListener("test-rover-radio-loss", () => {
      gatt.disconnect();
      device.dispatchEvent(new Event("gattserverdisconnected"));
    });
    window.addEventListener("test-rover-ready", () => { behavior = "ready"; });
    window.addEventListener("test-rover-library", () => { roverLibrary = true; });
    window.addEventListener("test-rover-cancel-chooser", () => { cancelChooser = true; });
    window.addEventListener("test-rover-missing-uart", () => { missingUart = true; });
    Object.defineProperty(navigator, "bluetooth", { value: {
      async requestDevice(options: { filters?: { namePrefix?: string }[]; acceptAllDevices?: boolean; optionalServices?: string[] }) {
        const expectedFilter = missingUart
          ? options.acceptAllDevices === true && options.filters === undefined
          : options.filters?.some((filter) => filter.namePrefix === "ohstem-");
        if (!navigator.userActivation.isActive || !expectedFilter
          || !options.optionalServices?.includes(service)) throw new Error("Invalid Rover chooser");
        if (cancelChooser) {
          cancelChooser = false;
          throw new DOMException("Canceled", "NotFoundError");
        }
        return device;
      },
    } });
  });
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit Rover", exact: true }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("BLE Rover");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await page.getByRole("heading", { name: "BLE Rover", exact: true }).waitFor();
  await page.evaluate(async () => {
    const projectId = location.pathname.split("/").at(-1)!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kido-code-studio");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("projects", "readwrite");
        const store = tx.objectStore("projects");
        const request = store.get(projectId);
        request.onsuccess = () => {
          const project = request.result;
          project.workspace.blocks.blocks[0].inputs = { BODY: { block: {
            id: "ble-rover-forward", type: "kido_rover_timed", fields: { SPEED: 30, SECONDS: 1 },
          } } };
          store.put(project);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
  await page.reload();
  const connect = page.getByRole("button", { name: "Kết nối thiết bị", exact: true });
  const connected = page.getByRole("button", { name: "Đã kết nối", exact: true });
  const dialog = page.getByRole("dialog", { name: "Kết nối thiết bị" });
  const bluetooth = dialog.getByRole("button", { name: "Bluetooth", exact: true });
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-cancel-chooser")));
  await connect.click();
  await bluetooth.click();
  await expect(page.getByText(/^Chưa chọn bo Yolo:Bit/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-missing-uart")));
  await connect.click();
  await dialog.getByRole("checkbox", { name: "Tìm cả bo đã đổi tên" }).check();
  await bluetooth.click();
  await expect(page.getByRole("alert").filter({ hasText: "không cung cấp đầy đủ dịch vụ hoặc kênh Bluetooth UART" })).toBeVisible();
  await connect.click();
  await dialog.getByRole("checkbox", { name: "Tìm cả bo đã đổi tên" }).uncheck();
  await bluetooth.click();
  const monitor = page.getByRole("region", { name: "Thiết bị thật" });
  const log = monitor.locator("pre");
  const run = page.getByRole("button", { name: "Chạy khối", exact: true });
  const stop = page.getByRole("button", { name: "Dừng", exact: true });
  const retry = monitor.getByRole("button", { name: "Kiểm tra lại" });
  await expect(connected).toBeVisible();
  await expect(run).toBeDisabled();
  await expect(retry).toBeVisible({ timeout: 8_000 });
  await expect(log).toContainText("B02 · Lỗi");
  await expect(log).not.toContainText("B03 · Đang chạy");
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-ready")));
  await retry.click();
  await expect(page.getByRole("alert").filter({ hasText: "ImportError: no module named 'rover'" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-library")));
  await retry.click();
  await expect(run).toBeEnabled();
  await expect(log).toContainText("B06 · Hoàn thành");
  await expect(log).not.toContainText('Notification · Text "RUN');
  await expect(log).toContainText(/TX\s+12 · 1 byte/);
  await expect(log).toContainText(/TX\s+13 · 1 byte/);

  await page.getByRole("button", { name: "Thu gọn nhật ký BLE" }).click();
  await expect(monitor).toBeHidden();
  await page.getByRole("button", { name: "Mở nhật ký BLE", exact: true }).click();
  await expect(monitor).toBeVisible();
  await run.click();
  await expect(log).toContainText('Notification · Text "RUN');
  await stop.click();
  await expect(page.getByText("Rover đã xác nhận thực thi lệnh dừng.")).toBeVisible();
  await expect(log).toContainText(/TX\s+03 · 1 byte/);
  await run.click();
  await expect(page.getByText("Rover đã chạy xong và xác nhận lệnh dừng.")).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-radio-loss")));
  await expect(connect).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Trạng thái động cơ chưa xác định." })).toBeVisible();
  await expect(log).toContainText("Trạng thái động cơ chưa xác định.");
  await connect.click();
  await bluetooth.click();
  await expect(run).toBeEnabled();
  await expect(log).not.toContainText('Notification · Text "RUN');
});
