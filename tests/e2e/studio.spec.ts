import { devices, expect, test } from "@playwright/test";

test("tạo, sửa, nhân bản và xóa dự án sau khi tải lại", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "Tạo dự án", exact: true }).click();
  await page.getByLabel("Tên dự án").fill("Dự án kiểm thử");
  await page.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await expect(page.getByRole("heading", { name: "Dự án kiểm thử" })).toBeVisible();
  await page.goto("/projects");
  await page.getByRole("button", { name: "Sửa", exact: true }).click();
  await page.getByLabel("Tên dự án").fill("Dự án đã sửa");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("link", { name: "Dự án đã sửa", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Nhân bản" }).click();
  await expect(page.getByRole("link", { name: "Dự án đã sửa (bản sao)" })).toBeVisible();
  await page.reload();
  const copy = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Dự án đã sửa (bản sao)" }) });
  await expect(copy).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await copy.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(copy).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Dự án đã sửa", exact: true })).toBeVisible();
});

test("kéo khối thật, chạy LED và giữ bản nháp Monaco sau tải lại", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  await expect(page.getByRole("heading", { name: "Đèn LED nhấp nháy" })).toBeVisible();
  const navigation = page.getByRole("navigation", { name: "Điều hướng chính" });
  await expect(navigation).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Quay lại", exact: true })).toHaveAttribute("href", "/templates");
  await expect(page.getByRole("button", { name: "Mở điều hướng" })).toHaveCount(0);
  const preview = page.getByRole("region", { name: "Nhật ký hoạt động" });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("log")).toContainText("[Info] Trình biên dịch: ESP-IDF 5.5.4");
  await expect.poll(async () => (await preview.boundingBox())?.width ?? 0).toBeGreaterThan(320);
  const workspace = page.locator(".blocklySvg");
  await expect(workspace).toBeVisible();
  await expect(workspace.getByText("lặp mãi", { exact: true })).toBeVisible();
  await expect(workspace.locator(".blocklyPath")).not.toHaveCount(0);
  const startBlock = workspace.getByText("khi bắt đầu", { exact: true });
  const startPath = workspace.locator(".blocklyDraggable")
    .filter({ has: page.getByText("khi bắt đầu", { exact: true }) }).locator(":scope > .blocklyPath");
  await expect(startPath).toHaveCSS("fill", "rgb(34, 124, 209)");
  const old = await startBlock.boundingBox();
  expect(old).toBeTruthy();
  await page.mouse.move(old!.x + 20, old!.y + 5);
  await page.mouse.down();
  await page.mouse.move(old!.x + 100, old!.y + 35, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await startBlock.boundingBox())!.x).toBeGreaterThan(old!.x + 30);
  await expect(page.getByText(/Đã lưu/)).toBeVisible();
  await page.reload();
  await expect.poll(async () => (await startBlock.boundingBox())?.x ?? 0).toBeGreaterThan(old!.x + 30);

  await workspace.getByText("500", { exact: true }).first().click();
  const delay = page.locator(".blocklyHtmlInput");
  await expect(delay).toBeVisible();
  await delay.fill("250");
  await delay.press("Enter");
  await expect(workspace.getByText("250", { exact: true })).toBeVisible();
  await expect(page.getByText(/Đã lưu/)).toBeVisible();
  await page.getByRole("button", { name: "Chạy khối" }).click();
  const activity = preview.getByRole("log");
  await expect(activity).toContainText("[Info] Đang chạy chương trình khối.");
  await expect(activity).toContainText("[Info] GPIO2 · Bật");
  await expect(activity).toContainText("[Info] GPIO2 · Tắt");
  await page.getByRole("button", { name: "Dừng", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chạy khối" })).toBeEnabled();
  await expect(page.getByText("Đã dừng mô phỏng.")).toBeVisible();
  await page.getByLabel("Ngôn ngữ").selectOption("javascript");
  const monaco = page.locator(".monaco-editor").first();
  await expect(monaco).toBeVisible();
  await expect(monaco.locator(".view-lines")).toContainText(/delay\(250\)/);
  await monaco.locator(".view-lines").click({ position: { x: 80, y: 9 } });
  await page.keyboard.press("Control+Home");
  await page.keyboard.insertText("// retained draft");
  await expect(page.getByText(/Bản nháp chỉnh sửa/)).toBeVisible();
  await expect(page.getByText(/Đã lưu/)).toBeVisible();
  await page.reload();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("retained draft");
  await expect(page.getByText(/Bản nháp chỉnh sửa/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("khối Blockly có âm thanh khi kéo thả và thanh cuộn nhóm biến mất", async ({ page }) => {
  await page.addInitScript(() => {
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (time?: number) {
      const root = document.documentElement;
      root.dataset.dragCues = String(Number(root.dataset.dragCues ?? 0) + 1);
      return start.call(this, time);
    };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  const category = page.getByRole("treeitem", { name: "GPIO", exact: true }).locator(".blocklyToolboxCategory");
  await category.click();
  const flyout = page.locator(".blocklyToolboxFlyout");
  const scrollbar = page.locator(".blocklyToolboxFlyout + .blocklyFlyoutScrollbar");
  const block = flyout.getByText("đọc GPIO", { exact: true });
  await expect(block).toBeVisible();
  await expect(scrollbar).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-drag-cues", /./);

  const origin = (await block.boundingBox())!;
  await page.mouse.move(origin.x + 5, origin.y + 6);
  await page.mouse.down();
  await page.mouse.move(origin.x + 400, origin.y + 28, { steps: 14 });
  await page.mouse.up();

  await expect(flyout).toBeHidden();
  await expect(scrollbar).toBeHidden();
  const placedBlock = page.locator(".blocklySvg").getByText("đọc GPIO", { exact: true });
  await expect(placedBlock).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-drag-cues", "2");
  const placed = (await placedBlock.boundingBox())!;
  await page.mouse.move(placed.x + 5, placed.y + 6);
  await page.mouse.down();
  await page.mouse.move(placed.x + 15, placed.y + 100, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator("html")).toHaveAttribute("data-drag-cues", "4");
  await expect(page.locator(".blocklyMainWorkspaceScrollbar.blocklyScrollbarVertical")).toBeVisible();
  await category.click();
  await expect(scrollbar).toBeVisible();

  const language = page.getByLabel("Ngôn ngữ");
  const code = page.locator(".monaco-editor .view-lines");
  for (const [mode, call] of [
    ["cpp", "kido::digitalRead(2)"],
    ["python", "kido.digitalRead(2)"],
    ["javascript", "studio.hardware.digitalRead(2)"],
  ]) {
    await language.selectOption(mode);
    await code.click({ position: { x: 75, y: 7 } });
    await page.keyboard.press("Control+End");
    await expect(code).toContainText(call);
  }
  await language.selectOption("blocks");
  await expect(placedBlock).toBeVisible();
});

test("Yolo:Bit cho phép đổi giữa Python, C++ và JavaScript", async ({ page }) => {
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit", exact: true }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("Đổi ngôn ngữ Yolo:Bit");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await expect(page.locator(".blocklySvg")).toBeVisible();

  const language = page.getByLabel("Ngôn ngữ");
  const code = page.locator(".monaco-editor .view-lines");
  for (const [mode, text] of [
    ["python", "import time"],
    ["cpp", "#include <Arduino.h>"],
    ["javascript", "export async function run(studio)"],
  ]) {
    await language.selectOption(mode);
    await expect(code).toContainText(text);
  }
  await language.selectOption("blocks");
  await expect(page.locator(".blocklySvg")).toBeVisible();
});

test("chuyển mã Arduino C++ đã sửa thành khối rồi lưu dự án", async ({ page }) => {
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  await page.getByLabel("Ngôn ngữ").selectOption("cpp");
  const code = page.locator(".monaco-editor .view-lines");
  const importBlocks = page.getByRole("button", { name: "Tạo khối từ C++" });

  await code.click({ position: { x: 80, y: 9 } });
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("void setup() { unsupported(); }");
  await importBlocks.click();
  await expect(page.getByRole("alert").filter({ hasText: "unsupported" })).toBeVisible();

  await code.click({ position: { x: 80, y: 9 } });
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText('void setup() { pinMode(2, OUTPUT); }\nvoid loop() { digitalWrite(2, HIGH); delay(321); }');
  page.once("dialog", (dialog) => dialog.accept());
  await importBlocks.click();
  await expect(page.getByText("Đã tạo khối từ mã C++.")).toBeVisible();
  const delayBlock = page.locator(".blocklySvg").getByText("321", { exact: true });
  await expect(delayBlock).toBeVisible();
  await expect(page.getByText(/Đã lưu$/)).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(delayBlock).toBeVisible();
});

test("điều khiển IoT nhận ACK và chia sẻ dữ liệu sau tải lại", async ({ page }) => {
  await page.goto("/iot/demo-smart-home");
  const light = page.getByRole("switch", { name: "Đèn phòng" });
  await expect(light).toHaveAttribute("aria-checked", "false");
  await light.click();
  await expect(light).toHaveAttribute("aria-checked", "true");
  const bar = page.getByRole("slider", { name: "Tốc độ quạt" });
  await bar.focus();
  await page.keyboard.press("Home");
  await page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Tốc độ quạt" }) }).getByRole("button", { name: "Gửi giá trị" }).click();
  await expect(page.getByText("Đã nhận ACK.")).toHaveCount(2);
  await page.getByRole("button", { name: "Chế độ chỉnh sửa" }).click();
  await page.getByRole("button", { name: "Thêm tiện ích" }).click();
  await page.getByLabel("Tên tiện ích").fill("LED kiểm thử");
  await page.getByLabel("Loại tiện ích").selectOption("led");
  await page.getByLabel("Kênh", { exact: true }).selectOption("V3");
  await page.getByRole("button", { name: "Lưu tiện ích" }).click();
  await expect(page.getByRole("heading", { name: "LED kiểm thử" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "LED kiểm thử" })).toBeVisible();
  await expect(light).toHaveAttribute("aria-checked", "true");
  await expect(bar).toHaveValue("0");
  await page.goto("/devices/esp32-002");
  await expect(page.getByText(/Đèn LED · Bật · Đã xác nhận/)).toBeVisible();
  await page.getByRole("button", { name: "Chuyển ngoại tuyến" }).click();
  await expect(page.getByRole("button", { name: "Chuyển trực tuyến" })).toBeVisible();
  await page.goto("/iot/demo-smart-home");
  await expect(light).toBeDisabled();
});

test("robot dừng khi thả phím hoặc chuyển ngoại tuyến", async ({ page }) => {
  await page.goto("/robot-control");
  await expect(page.getByRole("button", { name: "Tiến", exact: true })).toBeEnabled();
  const state = page.getByTestId("robot-direction");
  await page.keyboard.down("ArrowUp");
  await expect(state).toHaveAttribute("data-direction", "forward");
  await page.keyboard.up("ArrowUp");
  await expect(state).toHaveAttribute("data-direction", "stop");
  await expect(page.getByText("Đã nhận ACK dừng.")).toBeVisible();
  await page.goto("/devices/esp32-001");
  await page.getByRole("button", { name: "Chuyển ngoại tuyến" }).click();
  await expect(page.getByRole("button", { name: "Chuyển trực tuyến" })).toBeVisible();
  await page.goto("/robot-control");
  await expect(page.getByRole("button", { name: "Tiến", exact: true })).toBeDisabled();
  await expect(state).toHaveAttribute("data-direction", "stop");
});

test("Rover mô phỏng khi hủy chọn cổng và nạp Blockly qua USB khi đã kết nối", async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => {
    const encoder = new TextEncoder();
    let input: ReadableStreamDefaultController<Uint8Array>;
    let command = "";
    let staged: number[] = [];
    let cancelChooser = true;
    let failNextUpload = false;
    const send = (text: string) => input.enqueue(encoder.encode(text));
    const port = Object.assign(new EventTarget(), {
      readable: new ReadableStream<Uint8Array>({ start(controller) { input = controller; } }),
      writable: new WritableStream<Uint8Array>({ write(bytes) {
        const text = new TextDecoder().decode(bytes);
        if (text === "\x01") {
          command = "";
          send("raw REPL; CTRL-B to exit\r\n>");
        } else if (text === "\x04") {
          const source = command;
          command = "";
          const marker = source.match(/print\("(KIDO_OK|KIDO_(?:ROVER|STOP)_[a-f0-9-]+)"\)/)?.[1];
          if (marker) {
            if (source.includes("try:\n    import homebit3_rgbled") && !document.documentElement.dataset.usbDriver) {
              send("OK\x04ImportError: Cài driver qua USB MicroPython: homebit3_rgbled.py.\r\n\x04>");
              return;
            }
            send(`OK${marker}\r\n\x04\x04>`);
            if (source.includes("rover.forward(42)")) throw new Error("Upload should only save the program");
          } else if (/open\("_kido_(main|homebit3_rgbled)\.tmp", "wb"\)/.test(source)) {
            staged = [];
            send("OK\x04\x04>");
          } else if (/open\("_kido_(main|homebit3_rgbled)\.tmp", "ab"\)/.test(source)) {
            if (failNextUpload) {
              failNextUpload = false;
              send("OK\x04OSError: ENOSPC\r\n\x04>");
              return;
            }
            const encoded = /_kido_decode\("([A-Za-z0-9+/=]+)"\)/.exec(source)?.[1];
            if (!encoded) throw new Error("Invalid USB upload chunk");
            staged.push(...Array.from(atob(encoded), (byte) => byte.charCodeAt(0)));
            send("OK\x04\x04>");
          } else if (source.includes('os.rename("_kido_main.tmp", "main.py")')) {
            if (!source.includes(`[6] == ${staged.length},`)) throw new Error("Invalid USB upload size");
            document.documentElement.dataset.usbMain = new TextDecoder().decode(Uint8Array.from(staged));
            send("OK\x04\x04>");
          } else if (source.includes('os.rename("_kido_homebit3_rgbled.tmp", "homebit3_rgbled.py")')) {
            document.documentElement.dataset.usbDriver = new TextDecoder().decode(Uint8Array.from(staged));
            send("OK\x04\x04>");
          } else {
            throw new Error("Unexpected USB command");
          }
        } else if (!text.includes("\x03") && text !== "\x02") command += text;
      } }),
      async open({ baudRate }: { baudRate: number }) {
        if (baudRate !== 115200) throw new Error("Unexpected baud rate");
      },
      async close() {},
    });
    window.addEventListener("test-rover-fail-usb-upload", () => { failNextUpload = true; });
    Object.defineProperty(navigator, "serial", { value: {
      requestPort: async () => {
        if (!navigator.userActivation.isActive) throw new DOMException("Missing user activation", "SecurityError");
        if (cancelChooser) {
          cancelChooser = false;
          throw new DOMException("Canceled", "NotFoundError");
        }
        return port;
      },
    } });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit" }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("Thử Rover");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await expect(page.getByRole("heading", { name: "Thử Rover" })).toBeVisible();
  await expect(page.getByRole("treeitem", { name: "Rover", exact: true })).toHaveCount(0);
  for (const name of ["Cơ bản", "Vòng lặp", "Logic", "Tính toán", "Chữ viết", "Biến", "Ngõ vào", "GPIO", "Âm nhạc", "LED", "Bluetooth"]) {
    await expect(page.getByRole("treeitem", { name, exact: true })).toBeVisible();
  }

  await page.evaluate(async () => {
    const projectId = location.pathname.split("/").at(-1)!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("kido-code-studio");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("projects", "readwrite");
        const store = tx.objectStore("projects");
        const request = store.get(projectId);
        request.onsuccess = () => {
          const project = request.result;
          project.workspace.blocks.blocks[0].inputs = { BODY: { block: {
            id: "rover-test-forward", type: "kido_rover_timed", fields: { SPEED: 30, SECONDS: 0.1 },
            next: { block: { id: "homebit-test-led", type: "kido_homebit_rgb" } },
          } } };
          store.put(project);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
  await page.reload();
  await page.locator(".blocklySvg").getByText("30", { exact: true }).click();
  const speed = page.locator(".blocklyHtmlInput");
  await speed.fill("42");
  await speed.press("Enter");
  await expect(page.locator(".blocklySvg").getByText("42", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Chạy khối" }).click();
  await expect(page.getByRole("button", { name: "Chạy khối", exact: true })).toBeDisabled();
  await page.getByLabel("Ngôn ngữ").selectOption("python");
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("rover.forward(42)");
  await page.getByRole("button", { name: "Kết nối thiết bị", exact: true }).click();
  await page.getByRole("dialog", { name: "Kết nối thiết bị" }).getByRole("button", { name: "USB MicroPython", exact: true }).click();
  await expect(page.getByRole("log").getByText(/Chưa chọn cổng USB/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Chạy khối" })).toBeEnabled();
  await expect(page.getByRole("region", { name: "Nhật ký hoạt động" })).toBeVisible();

  await page.getByRole("button", { name: "Kết nối thiết bị", exact: true }).click();
  await page.getByRole("dialog", { name: "Kết nối thiết bị" }).getByRole("button", { name: "USB MicroPython", exact: true }).click();
  const connected = page.getByRole("button", { name: "Đã kết nối", exact: true });
  const upload = page.getByRole("button", { name: "Nạp chương trình", exact: true });
  const success = page.getByRole("log").getByText("Đã nạp chương trình vào Yolo:Bit qua USB (main.py).");
  await expect(connected).toBeVisible();
  await upload.click();
  await expect(page.getByRole("log")).toContainText("Cài driver qua USB MicroPython: homebit3_rgbled.py.");
  await expect(page.locator("html")).not.toHaveAttribute("data-usb-main");
  await page.getByLabel("Ngôn ngữ").selectOption("blocks");
  await page.getByRole("button", { name: "Khối lệnh mở rộng", exact: true }).click();
  await page.getByRole("button", { name: "Thêm HOME:BIT V3", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("treeitem", { name: "HOME:BIT V3", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cài driver .py", exact: true })).toBeEnabled();
  const driver = "class RGBLed:\n    def show(self, index, color):\n        pass\n";
  await page.getByLabel("Tệp driver .py").setInputFiles({
    name: "homebit3_rgbled.py", mimeType: "text/x-python", buffer: Buffer.from(driver),
  });
  await expect(page.getByRole("log")).toContainText("Đã cài driver qua USB: homebit3_rgbled.py.");
  await expect(page.locator("html")).toHaveAttribute("data-usb-driver", driver);
  await upload.click();
  await expect(success).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-usb-main", /rover\.forward\(42\)[\s\S]+finally:\s+rover\.stop\(\)/);
  await expect(page.locator("html")).toHaveAttribute("data-usb-main", /_kido_home_rgb_14\.show\(0, \(255, 0, 0\)\)/);
  await page.evaluate(() => window.dispatchEvent(new Event("test-rover-fail-usb-upload")));
  await upload.click();
  await expect(page.getByRole("log")).toContainText("OSError: ENOSPC");
  await expect(page.locator("html")).toHaveAttribute("data-usb-main", /rover\.forward\(42\)/);
  await upload.click();
  await expect(success).toHaveCount(2);
  await connected.click();
  await expect(page.getByRole("button", { name: "Kết nối thiết bị", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("tìm và thêm tiện ích ngay trong trình lập trình", async ({ page }) => {
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  const open = page.getByRole("button", { name: "Khối lệnh mở rộng", exact: true });
  const group = page.getByRole("treeitem", { name: "ESP32 DevKit V1", exact: true });
  await expect(group).toHaveCount(0);
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Khối lệnh mở rộng" });
  const search = dialog.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("tri tuyet doi");
  await expect(dialog.getByRole("heading", { name: "Thư viện ESP32 DevKit V1" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Thư viện ESP32-S3" })).toHaveCount(0);
  await expect(dialog.getByRole("heading", { name: "Thư viện Rover" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Thêm Thư viện ESP32 DevKit V1" }).click();
  await expect(dialog.getByRole("button", { name: "Bỏ Thư viện ESP32 DevKit V1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await group.click();
  const flyout = page.getByRole("listbox", { name: "ESP32 DevKit V1 blocks" });
  for (const section of ["PWM và servo", "Động cơ", "Wi-Fi và IoT mẫu", "Toán mở rộng", "Logic mở rộng"]) {
    await expect(flyout.getByRole("option", { name: `${section}, heading`, exact: true })).toHaveCount(1);
  }
  await expect(flyout.getByRole("option", { name: /trị tuyệt đối/ })).toBeVisible();
  await page.reload();
  await expect(group).toBeVisible();
  await open.click();
  await dialog.getByRole("button", { name: "Bỏ Thư viện ESP32 DevKit V1" }).click();
  await page.keyboard.press("Escape");
  await expect(group).toHaveCount(0);
  await expect(page.getByRole("treeitem", { name: "Tính toán", exact: true })).toBeVisible();
});

test("mở nhóm HOME:BIT và kéo thêm khối vào dự án vừa nhập", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1120 });
  const now = new Date().toISOString();
  const name = "Bài thực hành DHT20";
  await page.goto("/projects");
  await page.locator('input[type="file"]').setInputFiles({
    name: "dht20.kido.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "kido-project", version: 1,
      project: {
        id: "16496729-8315-4e1b-8d15-df86ac12e4a2", name, description: "", boardId: "esp32-devkit-v1", language: "blocks",
        workspace: { blocks: { languageVersion: 0, blocks: [{
          type: "kido_homebit_esp_i2c", fields: { SDA: 21, SCL: 22, LCD: "21" }, x: 24, y: 24,
        }] } },
        schemaVersion: 1, generatedCode: {}, editedCode: {}, components: [], createdAt: now, updatedAt: now,
      },
    })),
  });
  await page.getByRole("link", { name, exact: true }).click();
  const group = page.getByRole("treeitem", { name: "HOME:BIT V3", exact: true });
  await group.click();
  const workspace = page.locator(".blocklySvg");
  const label = "cập nhật cảm biến nhiệt độ và độ ẩm DHT20";
  const measure = page.locator(".blocklyToolboxFlyout").getByText(label, { exact: true });
  await expect(measure).toBeVisible();
  const from = (await measure.boundingBox())!;
  const canvas = (await workspace.boundingBox())!;
  await page.mouse.move(from.x + 5, from.y + 6);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.72, canvas.y + canvas.height * 0.45, { steps: 12 });
  await page.mouse.up();
  await expect(workspace.getByText(label, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Khối lệnh mở rộng", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Khối lệnh mở rộng" });
  await expect(dialog.getByRole("article").filter({ has: page.getByRole("heading", { name: "HOME:BIT V3" }) }))
    .toContainText("Dự án đang dùng");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(group).toBeVisible();
  await expect(workspace.getByText(label, { exact: true })).toBeVisible();
});

test("mở cổng và chạy hoặc dừng ESP32 qua USB từ thanh công cụ", async ({ page }) => {
  await page.addInitScript(() => {
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let input: ReadableStreamDefaultController<Uint8Array>;
    let code = "";
    const send = (text: string) => input.enqueue(encoder.encode(text));
    const port = Object.assign(new EventTarget(), {
      readable: new ReadableStream<Uint8Array>({ start(controller) { input = controller; } }),
      writable: new WritableStream<Uint8Array>({ write(bytes) {
        const text = decoder.decode(bytes);
        if (text === "\x01") {
          code = "";
          send("raw REPL; CTRL-B to exit\r\n>");
        } else if (text === "\x04") {
          const marker = code.match(/KIDO_STOP_[a-f\d-]+/)?.[0];
          if (code.includes("_kido_deadline =")) {
            document.documentElement.dataset.usbProgram = code;
            send("OKESP32 running\r\n");
          } else {
            if (code.includes("_kido_cleanup()")) document.documentElement.dataset.usbStopped = "true";
            send(`OK${marker}\r\n\x04\x04>`);
          }
          code = "";
        } else if (!text.includes("\x03") && text !== "\x02") code += text;
      } }),
      async open({ baudRate }: { baudRate: number }) {
        if (baudRate !== 115200) throw new Error("Unexpected baud rate");
      },
      async close() { document.documentElement.dataset.usbClosed = "true"; },
    });
    Object.defineProperty(navigator, "serial", { value: { requestPort: async () => {
      if (!navigator.userActivation.isActive) throw new DOMException("Missing user activation", "SecurityError");
      return port;
    } } });
  });
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  const simulation = page.getByRole("region", { name: "Nhật ký hoạt động" });
  const workspace = page.getByLabel("Không gian khối lệnh Blockly");
  await expect(simulation).toBeVisible();
  const original = (await workspace.boundingBox())!.width;
  await page.getByRole("separator").press("ArrowRight");
  await expect.poll(async () => (await workspace.boundingBox())!.width).toBeLessThan(original);
  await page.getByRole("button", { name: "Thu gọn nhật ký hoạt động" }).click();
  await expect(simulation).toBeHidden();
  await expect.poll(async () => (await workspace.boundingBox())?.width ?? 0).toBeGreaterThan(original + 200);
  await page.getByRole("button", { name: "Mở nhật ký hoạt động" }).click();
  await expect(simulation).toBeVisible();

  const usb = page.getByRole("log");
  const run = page.getByRole("button", { name: "Chạy khối", exact: true });
  const stop = page.getByRole("button", { name: "Dừng", exact: true });
  const connected = page.getByRole("button", { name: "Đã kết nối", exact: true });
  const connection = page.getByRole("button", { name: "Kết nối thiết bị" });
  await connection.click();
  const dialog = page.getByRole("dialog", { name: "Kết nối thiết bị" });
  await expect(dialog.getByRole("button", { name: /WiFi/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "USB MicroPython", exact: true }).click();
  await expect(connected).toBeVisible();
  await expect(run).toBeEnabled();
  await expect(usb.getByText(/Đã mở kết nối USB/)).toBeVisible();
  await run.click();
  await expect(page.locator("html")).toHaveAttribute("data-usb-program", /_kido_pin\(2, Pin\.OUT\)\.value\(int\(True\)\)/);
  await expect(usb).not.toContainText("ESP32 running");
  await expect(run).toBeDisabled();
  await stop.click();
  await expect(page.locator("html")).toHaveAttribute("data-usb-stopped", "true");
  await expect(run).toBeEnabled();
  await connected.click();
  await expect(page.locator("html")).toHaveAttribute("data-usb-closed", "true");
  await expect(connection).toBeVisible();
  await run.click();
  await expect(stop).toBeEnabled();
});

test("cổng USB chưa phản hồi MicroPython không báo đã kết nối", async ({ page }) => {
  await page.addInitScript(() => {
    const port = Object.assign(new EventTarget(), {
      readable: new ReadableStream<Uint8Array>(),
      writable: new WritableStream<Uint8Array>(),
      async open() {},
      async close() {},
    });
    Object.defineProperty(navigator, "serial", { value: { requestPort: async () => port } });
  });
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  const connect = page.getByRole("button", { name: "Kết nối thiết bị", exact: true });
  const run = page.getByRole("button", { name: "Chạy khối", exact: true });
  await connect.click();
  await page.getByRole("dialog").getByRole("button", { name: "USB MicroPython", exact: true }).click();
  await expect(page.getByRole("button", { name: "Đang kiểm tra MicroPython…" })).toBeVisible();
  await expect(run).toBeDisabled();
  const unverified = page.getByRole("button", { name: "USB chưa xác minh" });
  await expect(unverified).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole("button", { name: "Đã kết nối", exact: true })).toHaveCount(0);
  await expect(run).toBeDisabled();
  await unverified.click();
  await expect(connect).toBeVisible();
  await expect(run).toBeEnabled();
});

test("xuất mẫu LED thành chương trình khởi động ESP-IDF", async ({ page }) => {
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất mã nguồn", exact: true }).click();
  const source = await download;
  expect(source.suggestedFilename()).toBe("Đèn LED nhấp nháy.esp-idf.cpp");
  const stream = await source.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  const code = Buffer.concat(chunks).toString("utf8");
  expect(code).toContain("void kido_run_program()");
  expect(code).toContain("kido_mode<2, GPIO_MODE_OUTPUT>();");
  expect(code).toMatch(/void lap_mai\(\) \{\s+kido_write<2>\(true\);\s+kido_delay\(500\.0\);\s+kido_write<2>\(false\);/);
  expect(code).toMatch(/bai_hoc\.khi_bat_dau\(\);\s+while \(kido_live::persistent_enabled\(\)\) \{\s+bai_hoc\.lap_mai\(\);/);
  await expect(page.getByText(/Đã xuất mã nguồn cho ESP-IDF/)).toBeVisible();
  const compiler = page.getByRole("combobox", { name: "Trình biên dịch" });
  await expect(compiler).toHaveValue("esp-idf");
  await compiler.selectOption("platformio");
  await expect(page.locator(".blocklySvg").getByText("lặp mãi", { exact: true })).toBeVisible();
  const pioDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất mã nguồn", exact: true }).click();
  expect((await pioDownload).suggestedFilename()).toBe("Đèn LED nhấp nháy.platformio.cpp");
  await page.reload();
  await expect(compiler).toHaveValue("platformio");
});

test("nạp PlatformIO tự build, lọc Info và build lại sau khi sửa khối", async ({ page }) => {
  const requests: unknown[] = [];
  const tokens: (string | undefined)[] = [];
  const firstBuild = Promise.withResolvers<void>();
  await page.addInitScript(() => {
    const port = Object.assign(new EventTarget(), {
      readable: new ReadableStream<Uint8Array>(),
      writable: new WritableStream<Uint8Array>(),
      getInfo() { return {}; },
      async open() {},
      async close() {},
    });
    window.addEventListener("test-unplug-firmware", () => port.dispatchEvent(new Event("disconnect")));
    Object.defineProperty(navigator, "serial", { value: { async requestPort() {
      if (!navigator.userActivation.isActive) throw new Error("Missing user activation");
      const { dataset } = document.documentElement;
      dataset.espIdfChooserCount = String(Number(dataset.espIdfChooserCount ?? 0) + 1);
      return port;
    } } });
  });
  await page.route("**/api/v1/firmware/compile", async (route) => {
    const headers = {
      "Access-Control-Allow-Origin": new URL(page.url()).origin,
      "Access-Control-Expose-Headers": "X-Guest-Token",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        ...headers, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type, X-Guest-Token",
      } });
      return;
    }
    tokens.push(route.request().headers()["x-guest-token"]);
    expect(route.request().headers()["authorization"]).toBeUndefined();
    requests.push(route.request().postDataJSON());
    if (requests.length === 2) {
      await route.fulfill({ status: 401, headers, json: { code: "forbidden", message: "Token đã hết hạn" } });
      return;
    }
    if (requests.length === 1) await firstBuild.promise;
    await route.fulfill({ headers: { ...headers, "X-Guest-Token": "test-guest" }, contentType: "application/x-ndjson", body: [
      { type: "timing", stage: "Generate Code", ms: 1 },
      { type: "timing", stage: "Cache Lookup", ms: 5, cache: "miss" },
      { type: "timing", stage: "Compile", ms: 50 },
      { type: "line", level: "Info", text: "info-only-build-message" },
      { type: "line", level: "Warning", text: "test.cpp: warning: cảnh báo biên dịch" },
      requests.length === 1
        ? { type: "success", firmware: [{ address: 0x10000, data: "AA==", md5: "00000000000000000000000000000000" }] }
        : { type: "error", code: "build_failed", message: "Chưa build được firmware để nạp qua USB." },
    ].map((event) => JSON.stringify(event) + "\n").join("") });
  });
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  await page.getByRole("button", { name: "Kết nối thiết bị", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Kết nối thiết bị" });
  await expect(dialog.getByRole("button", { name: /USB ESP-IDF|WiFi/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "USB MicroPython" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "USB KIDO-ESP32" })).toBeVisible();
  await dialog.getByRole("button", { name: "Đóng hộp thoại kết nối" }).click();
  const log = page.getByRole("log");
  await page.getByRole("combobox", { name: "Trình biên dịch" }).selectOption("platformio");
  await expect(log).toContainText("[Info] Trình biên dịch: PlatformIO (PIO Home)");
  await expect(page.getByRole("button", { name: "Biên dịch", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Nạp chương trình", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-esp-idf-chooser-count", "1");
  await expect.poll(() => requests.length).toBe(1);
  await expect(page.getByRole("button", { name: "Đang xử lý nạp…" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đang chờ BOOT/RST…" })).toHaveCount(0);
  firstBuild.resolve();
  await expect(page.getByRole("button", { name: "Đang chờ BOOT/RST…" })).toBeVisible();
  await expect(log).toContainText("[Warning] Đang chờ bootloader (tối đa 10 giây).");
  await expect(log).toContainText("[Info] Đang biên dịch bằng PlatformIO (PIO Home)");
  await expect(log).toContainText("[Info] Generate Code");
  await expect(log).toContainText("[Info] Cache Lookup");
  await expect(log).toContainText("[Info] Compile");
  await expect(page.getByRole("button", { name: "Đã chọn cổng USB nạp" })).toBeVisible();
  await expect(log.getByText(/\[Warning\].*cảnh báo biên dịch/)).toBeVisible();
  await expect(log).not.toContainText("info-only-build-message");
  await page.evaluate(() => window.dispatchEvent(new Event("test-unplug-firmware")));
  await expect(page.getByRole("button", { name: "Nạp chương trình", exact: true })).toBeEnabled();
  const workspace = page.locator(".blocklySvg");
  await workspace.getByText("500", { exact: true }).first().click();
  const delay = page.locator(".blocklyHtmlInput");
  await delay.fill("275");
  await delay.press("Enter");
  await expect(workspace.getByText("275", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Kết nối thiết bị", exact: true }).click();
  await dialog.getByRole("button", { name: "Chọn cổng USB để nạp", exact: true }).click();
  await expect(page.getByRole("button", { name: "Đã chọn cổng USB nạp" })).toBeEnabled();
  await expect(page.locator("html")).toHaveAttribute("data-esp-idf-chooser-count", "2");
  expect(requests).toHaveLength(1);
  await page.getByRole("button", { name: "Nạp chương trình", exact: true }).click();
  await expect(log.getByText(/\[Error\].*Chưa build được firmware/)).toBeVisible();
  await expect(log).toContainText("[Info] Total Time");
  await expect(page.locator("html")).toHaveAttribute("data-esp-idf-chooser-count", "2");
  expect(tokens).toEqual([undefined, "test-guest", undefined]);
  expect(requests).toHaveLength(3);
  expect(requests[2]).toEqual(requests[1]);
  expect(requests[1]).toEqual({
    board: "esp32-devkit-v1",
    compiler: "platformio",
    program: expect.objectContaining({
      startup: [expect.objectContaining({ kind: "mode", pin: 2 })],
      forever: expect.arrayContaining([expect.objectContaining({ kind: "delay", value: expect.objectContaining({ kind: "number", value: 275 }) })]),
    }),
  });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Sao chép nhật ký" }).click();
  await expect(page.getByText("Đã sao chép nhật ký.")).toBeVisible();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toMatch(/\[\d\d:\d\d:\d\d\] \[Warning\] test.cpp/);
  expect(clipboard).toContain("[Info] Đang biên dịch bằng PlatformIO (PIO Home)");
  expect(clipboard).not.toContain("info-only-build-message");
  await page.getByRole("button", { name: "Xóa nhật ký" }).click();
  await expect(log).toHaveText("Chưa có nhật ký.");
});

test("cài một lần để mở toàn bộ khối Rover trong một nhóm", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit" }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("Mở rộng Rover");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await page.getByRole("button", { name: "Khối lệnh mở rộng", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Khối lệnh mở rộng" });
  await dialog.getByRole("searchbox").fill("hong ngoai");
  await dialog.getByRole("button", { name: "Thêm Thư viện Rover" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("treeitem", { name: "Rover", exact: true }).click();
  const flyout = page.getByRole("listbox", { name: "Rover blocks" });
  for (const name of [/tốc độ bánh trái/, /lưu tỉ lệ tốc độ/, /quay servo 360/, /giá trị mắt dò đường/, /đặt màu từng LED RGB/, /khi nhận mã hồng ngoại/]) {
    await expect(flyout.getByRole("option", { name })).toHaveCount(1);
  }

  const blocks = flyout.getByRole("option");
  const background = page.locator(".blocklyToolboxFlyout .blocklyFlyoutBackground");
  const scrollbar = page.locator(".blocklyToolboxFlyout + .blocklyFlyoutScrollbar.blocklyScrollbarVertical");
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport);
    await expect(scrollbar).toBeVisible();
    await background.scrollIntoViewIfNeeded();
    const panel = (await background.boundingBox())!;
    const first = (await blocks.first().boundingBox())!;
    expect((await blocks.nth(1).boundingBox())!.y).toBeGreaterThan(first.y);

    const x = panel.x + 5;
    const y = panel.y + 170;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const distance of [30, 60, 90, 120]) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - distance }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await blocks.first().boundingBox())!.y).toBeLessThan(first.y - 30);
  }
});

test("hộp công cụ màn hình nhỏ xếp dọc và hỗ trợ chạm", async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    userAgent: devices["Pixel 7"].userAgent,
  });
  try {
    await page.goto("/templates");
    await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" })
      .getByRole("button", { name: "Dùng mẫu" }).click();
    const toolbox = page.locator(".studio-blockly .blocklyToolbox");
    await expect(toolbox).toHaveAttribute("layout", "v");
    expect(await toolbox.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await toolbox.evaluate((element) => element.clientWidth));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const category = page.getByRole("treeitem", { name: "Cơ bản", exact: true });
    expect((await category.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await category.tap();
    const flyout = page.getByRole("listbox", { name: "Cơ bản blocks" });
    await expect(flyout.getByRole("option", { name: /khi bắt đầu/ })).toBeVisible();
    await expect(page.getByRole("treeitem", { name: /^(Nâng cao|Danh sách)$/ })).toHaveCount(0);
    const gpio = page.getByRole("treeitem", { name: "GPIO", exact: true });
    await gpio.tap();
    await expect(page.getByRole("listbox", { name: "GPIO blocks" })).toBeVisible();
    const workspace = page.getByLabel("Không gian khối lệnh Blockly");
    const simulator = page.getByRole("region", { name: "Nhật ký hoạt động" });
    expect((await simulator.boundingBox())!.y).toBeGreaterThan((await workspace.boundingBox())!.y);

    await gpio.tap();
    const delayBlock = workspace.getByText("500", { exact: true }).first();
    await delayBlock.tap();
    const value = page.locator(".blocklyHtmlInput");
    await expect(value).toBeFocused();
    const distanceFromCenter = () => value.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const viewport = window.visualViewport!;
      return Math.hypot(
        rect.x + rect.width / 2 - viewport.offsetLeft - viewport.width / 2,
        rect.y + rect.height / 2 - viewport.offsetTop - viewport.height / 2,
      );
    });
    await expect.poll(distanceFromCenter).toBeLessThan(2);
    await page.setViewportSize({ width: 390, height: 650 });
    await expect.poll(distanceFromCenter).toBeLessThan(2);
    await value.fill("250");
    await value.press("Escape");
    await expect(value).toBeHidden();
    await expect(delayBlock).toBeVisible();
    await delayBlock.tap();
    await value.fill("250");
    await value.press("Enter");
    await expect(value).toBeHidden();
    await expect(workspace.getByText("250", { exact: true })).toBeVisible();
  } finally {
    await page.close();
  }
});

test("ESP32 mở các nhóm khối chung và chạy ma trận trong mô phỏng", async ({ page }) => {
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" })
    .getByRole("button", { name: "Dùng mẫu" }).click();
  for (const [name, label] of [
    ["Cơ bản", "hiện hình tự vẽ"],
    ["Âm nhạc", "phát âm"],
    ["Bluetooth", "gửi số"],
    ["Vòng lặp", "với mỗi số"],
  ]) {
    await page.getByRole("treeitem", { name, exact: true }).click();
    await expect(page.getByRole("listbox", { name: `${name} blocks` }).getByRole("option", { name: new RegExp(label) })).toBeVisible();
  }

  await page.evaluate(async () => {
    const request = indexedDB.open("kido-code-studio");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction("projects", "readwrite");
      const store = tx.objectStore("projects");
      const project = store.get(location.pathname.split("/").at(-1)!);
      project.onsuccess = () => {
        const record = project.result;
        record.workspace = { blocks: { languageVersion: 0, blocks: [{
          type: "kido_start", inputs: { BODY: { block: { type: "kido_display_pattern", fields: { A0: "TRUE" } } } },
        }] } };
        store.put(record);
      };
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
  await page.reload();
  await page.getByRole("button", { name: "Chạy khối" }).click();
  const matrix = page.getByRole("img", { name: "Ma trận LED mô phỏng 5×5" });
  await expect(matrix.locator("span")).toHaveCount(25);
  await expect(matrix.locator("span").first()).toHaveCSS("background-color", "rgb(255, 0, 0)");
});

test("lọc bo mạch và thêm hoặc gỡ cả thư viện Rover", async ({ page }) => {
  await page.goto("/extensions");
  await page.getByLabel("Bo mạch tương thích").selectOption("esp32-s3");
  await expect(page.getByRole("heading", { name: "Thư viện Rover" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Thư viện ESP32-S3" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Thư viện ESP32 DevKit V1" })).toHaveCount(0);
  await page.getByLabel("Bo mạch tương thích").selectOption("yolobit");
  await expect(page.getByRole("heading", { name: "HOME:BIT V3", exact: true })).toBeVisible();
  const search = page.getByPlaceholder("Tìm theo tên hoặc chức năng");
  await search.fill("https://github.com/AITT-VN/yolobit_extension_rover.git");
  await expect(page.getByText("Không tìm thấy tiện ích phù hợp.")).toBeVisible();
  await search.fill("Thư viện Rover");
  await page.getByRole("button", { name: "Thêm Thư viện Rover" }).click();
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit" }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("Dự án thư viện Rover");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await page.getByRole("treeitem", { name: "Rover", exact: true }).click();
  const flyout = page.getByRole("listbox", { name: "Rover blocks" });
  const stop = flyout.getByRole("option", { name: /dừng Rover/i });
  await expect(stop).toBeVisible();
  const from = (await stop.boundingBox())!;
  await page.mouse.move(from.x + 15, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(from.x + 400, from.y + 54, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".blocklySvg").getByText("dừng Rover", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Khối lệnh mở rộng", exact: true }).click();
  await page.getByRole("button", { name: "Bỏ Thư viện Rover" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("treeitem", { name: "Rover", exact: true })).toHaveCount(0);
  await expect(page.getByRole("treeitem", { name: "Vòng lặp", exact: true })).toBeVisible();
  await expect(page.locator(".blocklySvg").getByText("dừng Rover", { exact: true })).toBeVisible();
  await expect(page.locator(".blocklySvg").getByText("khi bắt đầu", { exact: true })).toBeVisible();
});
