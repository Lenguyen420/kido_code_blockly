import { expect, test } from "@playwright/test";

test("xác minh ESP32 qua PONG và nạp BLE OTA khi firmware đã hỗ trợ", async ({ page }) => {
  await page.addInitScript(() => {
    const device = new EventTarget();
    let refreshNotifications = false;
    let refreshed = false;
    const notify = Object.assign(new EventTarget(), {
      value: undefined as DataView | undefined,
      async startNotifications() { return this; },
      async stopNotifications() { refreshed = true; },
    });
    let part = 0;
    const nonce = new Uint8Array(17);
    let validProfile = false;
    let legacyFirmware = true;
    let hasDirectGatt = false;
    let programServiceAvailable = false;
    const programNotify = Object.assign(new EventTarget(), {
      value: undefined as DataView | undefined,
      async readValue() { return new DataView(Uint8Array.of(1).buffer); },
      async startNotifications() { return this; },
    });
    const programReceive = {
      async writeValueWithResponse(bytes: Uint8Array) {
        const text = new TextDecoder().decode(bytes);
        if (text !== "ON") throw new Error("Unexpected app message");
        programNotify.value = new DataView(Uint8Array.of(79, 75).buffer);
        programNotify.dispatchEvent(new Event("characteristicvaluechanged"));
      },
    };
    const receive = {
      async writeValueWithResponse(bytes: Uint8Array) {
        document.documentElement.dataset.pingWritten = "true";
        if (refreshNotifications && !refreshed) throw new DOMException("GATT notification unavailable", "UnknownError");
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
        refreshNotifications = true;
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
        disconnect() {
          if (this.connected && document.documentElement.dataset.enableProgramBle === "yes") programServiceAvailable = true;
          this.connected = false;
          part = 0;
        },
        async getPrimaryService(service: string) {
          if (service.startsWith("7da10021")) throw new DOMException("OTA service unavailable", "NotFoundError");
          if (service.startsWith("7da10011")) {
            if (!programServiceAvailable) throw new DOMException("App service unavailable", "NotFoundError");
            return { getCharacteristic: async (uuid: string) => uuid.startsWith("7da10012") ? programReceive : programNotify };
          }
          return { getCharacteristic: async (uuid: string) => {
            if (uuid.startsWith("7da10004")) {
              if (legacyFirmware) {
                legacyFirmware = false;
                throw new DOMException("Characteristic unavailable", "NotFoundError");
              }
              return { async readValue() {
                const mode = hasDirectGatt ? 2 : 1;
                hasDirectGatt = true;
                document.documentElement.dataset.bleGattMode = String(mode);
                return new DataView(Uint8Array.of(mode).buffer);
              } };
            }
            return uuid.startsWith("7da10002") ? receive : notify;
          } };
        },
      },
    });
    Object.defineProperty(navigator, "bluetooth", { value: { async requestDevice(options: { filters: { services: string[] }[]; optionalServices: string[] }) {
      if (!navigator.userActivation.isActive || options.filters[0].services[0] !== "7da10001-4db8-4662-b149-2f6bec462f7e" ||
        !options.optionalServices.includes("7da10011-4db8-4662-b149-2f6bec462f7e") ||
        !options.optionalServices.includes("7da10021-4db8-4662-b149-2f6bec462f7e")) throw new Error("Invalid BLE chooser");
      return device;
    } } });
  });
  await page.goto("/boards");
  expect(await page.evaluate(() => window.isSecureContext)).toBe(true);
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "ESP32-C3", exact: true }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("BLE C3");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  const connect = page.getByRole("button", { name: "Kết nối thiết bị", exact: true });
  const connected = page.getByRole("button", { name: "Đã kết nối", exact: true });
  const dialog = page.getByRole("dialog", { name: "Kết nối thiết bị" });
  await connect.click();
  await expect(dialog.getByRole("button", { name: /WiFi/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(page.getByRole("log")).toContainText("Hãy bấm Nạp chương trình qua USB");
  await expect(page.locator("html")).not.toHaveAttribute("data-ping-written", "true");
  await connect.click();
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-ble-gatt-mode", "1");
  await expect(connect).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-ping-written", "true");
  await connect.click();
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(page.getByText("Bo BLE không khớp với bo mạch đã chọn trong dự án.")).toBeVisible();
  await expect(connected).toHaveCount(0);
  await connect.click();
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(page.getByText("Đã nhận PONG từ KIDO-ESP32.")).toBeVisible();
  await expect(connected).toBeVisible();
  const log = page.getByRole("log");
  const upload = page.getByRole("button", { name: "Nạp chương trình", exact: true });
  await upload.click();
  await expect(log).toContainText("Bo chưa hỗ trợ Bluetooth OTA.");
  await expect(log).not.toContainText(/TX\s+01 01|RX\s+01 02/);
  await expect(page.getByRole("button", { name: "Chạy khối", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Gửi PING" }).click();
  await expect(page.getByText("Đã nhận PONG từ bo ESP32.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Gửi BLE", exact: true })).toHaveCount(0);
  await page.evaluate(() => { document.documentElement.dataset.enableProgramBle = "yes"; });
  await connected.click();
  await expect(connect).toBeVisible();
  await connect.click();
  await dialog.getByRole("button", { name: "Bluetooth", exact: true }).click();
  await expect(connected).toBeVisible();
  await expect(log.getByText("Đã nhận PONG từ KIDO-ESP32.", { exact: true })).toHaveCount(2);
  await page.getByRole("textbox", { name: "Văn bản BLE" }).fill("ệ".repeat(8));
  await page.getByRole("button", { name: "Gửi BLE", exact: true }).click();
  await expect(log).toContainText("Tin nhắn phải có từ 1 đến 20 byte UTF-8.");
  await page.getByRole("textbox", { name: "Văn bản BLE" }).fill("ON");
  await page.getByRole("button", { name: "Gửi BLE", exact: true }).click();
  await expect(log).toContainText('BLE TX · "ON"');
  await expect(log).toContainText('BLE RX · "OK"');

});

test("xác minh, nạp, chạy và dừng Blockly qua BLE Rover", async ({ page }) => {
  test.setTimeout(60_000);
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
    let ready = false;
    let cancelChooser = false;
    let missingUart = false;
    let ohstemSession = false;
    let rawRepl = false;
    let programAtBoot = true;
    let failUpload = false;
    let corruptChunk = true;
    let staged: number[] = [];
    let stagedChunks: number[] = [];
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
      properties: { write: true, writeWithoutResponse: false },
      async writeValueWithResponse(data: Uint8Array) {
        const text = new TextDecoder().decode(data);
        if (data.length > 20) throw new Error("Unexpected BLE chunk size");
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
          if (!ohstemSession) throw new Error("Interrupt requires an OhStem session");
          programAtBoot = false;
          command = "";
          return;
        }
        if (text === "\x02") {
          if (programAtBoot) return;
          rawRepl = false;
          command = "";
          return;
        }
        if (text === "\x01") {
          if (!ohstemSession || programAtBoot) throw new Error("Raw REPL unavailable");
          rawRepl = true;
          emit("raw REPL; CTRL-B to exit\r>");
          return;
        }
        if (rawRepl) {
          if (text !== "\x04") {
            command += text.replaceAll("\r", "\n");
            return;
          }
          let stdout = "";
          let stderr = "";
          const marker = /\nprint\("(KIDO_[a-f0-9-]+)"\)\n$/.exec(command)?.[1];
          if (command === "print(123456)") {
            stdout = ready ? "123456" : command;
          } else if (command === 'import yolobit\nprint("KIDO_YOLOBIT_READY")') {
            stdout = "KIDO_YOLOBIT_READY";
          } else if (command.startsWith("from rover import rover\n")) {
            if (roverLibrary) stdout = "KIDO_ROVER_READY";
            else stderr = "ImportError: no module named 'rover'";
          } else if (marker && command.startsWith("from rover import *\nrover.stop()\n")) {
            stdout = marker;
          } else if (marker && command.includes("rover.forward(30)") && command.includes("finally:\n    rover.stop()")) {
            runCount++;
            document.documentElement.dataset.roverRuns = String(runCount);
            if (runCount === 1) {
              command = "";
              emit("OKRUN\r\n");
              return;
            }
            stdout = marker;
          } else if (command.includes('open("_kido_main.tmp", "wb")')) {
            staged = [];
            stagedChunks = [];
            stdout = /print\("(KIDO_FILE_[a-f0-9]+_START)"\)/.exec(command)![1];
          } else if (command.startsWith("_kido_write_chunk(")) {
            if (failUpload) {
              failUpload = false;
              stderr = "OSError: ENOSPC";
            } else {
              const match = /^_kido_write_chunk\((\d+), (\d+), "([A-Za-z0-9+/=]+)", "(KIDO_FILE_[a-f0-9]+_\d+)"\)$/.exec(command);
              if (!match) throw new Error("Invalid upload chunk");
              const offset = Number(match[1]);
              stagedChunks.push(Number(match[2]));
              const bytes = Array.from(atob(match[3]), (byte) => byte.charCodeAt(0));
              if (corruptChunk) {
                corruptChunk = false;
                bytes.pop();
                document.documentElement.dataset.roverChunkRetried = "pending";
              } else if (document.documentElement.dataset.roverChunkRetried === "pending") {
                document.documentElement.dataset.roverChunkRetried = "yes";
              }
              for (const [index, byte] of bytes.entries()) staged[offset + index] = byte;
              stdout = `${match[4]} ${offset} ${btoa(String.fromCharCode(...staged.slice(offset, offset + Number(match[2]))))}`;
            }
          } else if (command.includes('os.rename("_kido_main.tmp", "main.py")')) {
            if (!command.includes(`[6] == ${staged.length},`)) throw new Error("Invalid file size check");
            document.documentElement.dataset.roverMain = new TextDecoder().decode(Uint8Array.from(staged));
            document.documentElement.dataset.roverChunkSizes = stagedChunks.join(",");
            stdout = /print\("(KIDO_FILE_[a-f0-9]+_SAVED)"\)/.exec(command)![1];
          } else {
            throw new Error("Unexpected upload command");
          }
          command = "";
          emit(`\r\nOK${stdout}\r\n\x04${stderr}\r\n\x04>`);
          return;
        }
        throw new Error("This Yolo:Bit only exposes Raw REPL over BLE");
      },
    };
    const gatt = {
      connected: false,
      async connect() { this.connected = true; return this; },
      disconnect() { this.connected = false; command = ""; ohstemSession = false; rawRepl = false; programAtBoot = true; },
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
    Object.assign(device, { name: "Yolo:Bit phòng STEM", gatt });
    window.addEventListener("test-rover-radio-loss", () => {
      gatt.disconnect();
      device.dispatchEvent(new Event("gattserverdisconnected"));
    });
    window.addEventListener("test-rover-ready", () => { ready = true; });
    window.addEventListener("test-rover-library", () => { roverLibrary = true; });
    window.addEventListener("test-rover-cancel-chooser", () => { cancelChooser = true; });
    window.addEventListener("test-rover-missing-uart", () => { missingUart = true; });
    window.addEventListener("test-rover-fail-upload", () => { failUpload = true; });
    Object.defineProperty(navigator, "bluetooth", { value: {
      async requestDevice(options: { filters?: unknown[]; acceptAllDevices?: boolean; optionalServices?: string[] }) {
        if (!navigator.userActivation.isActive || options.acceptAllDevices !== true || options.filters !== undefined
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
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit", exact: true }) });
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
  await expect(dialog.getByRole("checkbox", { name: "Tìm cả bo đã đổi tên" })).toHaveCount(0);
  await bluetooth.click();
  await expect(page.getByRole("log").getByText(/^Yolo:Bit phòng STEM không cung cấp đầy đủ dịch vụ hoặc kênh Bluetooth UART/)).toBeVisible();
  await connect.click();
  await bluetooth.click();
  const monitor = page.getByRole("region", { name: "Nhật ký hoạt động" });
  const log = monitor.getByRole("log");
  const run = page.getByRole("button", { name: "Chạy khối", exact: true });
  const stop = page.getByRole("button", { name: "Dừng", exact: true });
  const upload = page.getByRole("button", { name: "Nạp chương trình", exact: true });
  const retry = monitor.getByRole("button", { name: "Kiểm tra lại" });
  await expect(run).toBeDisabled();
  await expect(retry).toBeVisible({ timeout: 8_000 });
  await expect(log).not.toContainText("[Info]");
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-ready")));
  await retry.click();
  await expect(connected).toBeVisible();
  await expect(log.getByText("Yolo:Bit đã sẵn sàng chạy khối qua Bluetooth.")).toBeVisible();
  await run.click();
  await expect(log.getByText(/ImportError: no module named 'rover'/).first()).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-library")));
  await upload.click();
  await expect(log.getByText("Đã nạp chương trình vào Yolo:Bit qua Bluetooth (main.py).")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("html")).toHaveAttribute("data-rover-chunk-retried", "yes");
  const retrySizes = (await page.locator("html").getAttribute("data-rover-chunk-sizes"))!.split(",").map(Number);
  expect(retrySizes[0]).toBeGreaterThan(64);
  expect(retrySizes.slice(1).every((size) => size <= 64)).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("data-rover-main", /rover\.forward\(30\)[\s\S]+finally:\s+rover\.stop\(\)/);
  await expect(page.locator("html")).not.toHaveAttribute("data-rover-runs");
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-fail-upload")));
  await upload.click();
  await expect(log).toContainText("OSError: ENOSPC");
  await expect(page.locator("html")).toHaveAttribute("data-rover-main", /rover\.forward\(30\)/);

  await page.getByRole("button", { name: "Thu gọn nhật ký hoạt động" }).click();
  await expect(monitor).toBeHidden();
  await page.getByRole("button", { name: "Mở nhật ký hoạt động", exact: true }).click();
  await expect(monitor).toBeVisible();
  await run.click();
  await expect(page.locator("html")).toHaveAttribute("data-rover-runs", "1");
  await stop.click();
  await expect(page.getByText("Rover đã xác nhận thực thi lệnh dừng.")).toBeVisible();
  await run.click();
  await expect(page.getByText("Rover đã chạy xong và xác nhận lệnh dừng.")).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-radio-loss")));
  await expect(connect).toBeVisible();
  await expect(log).toContainText("Trạng thái động cơ chưa xác định.");
  await upload.click();
  await expect(log.getByText("Đã nạp chương trình vào Yolo:Bit qua Bluetooth (main.py).")).toHaveCount(2, { timeout: 15_000 });
  const fastSizes = (await page.locator("html").getAttribute("data-rover-chunk-sizes"))!.split(",").map(Number);
  expect(fastSizes.length).toBeLessThan(retrySizes.length - 1);
  await expect(run).toBeEnabled();
  await expect(page.locator("html")).toHaveAttribute("data-rover-runs", "2");
});
