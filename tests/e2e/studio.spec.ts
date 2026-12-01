import { expect, test } from "@playwright/test";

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
  const preview = page.getByRole("region", { name: "Mạch mô phỏng" });
  await expect(preview).toBeVisible();
  await expect(preview.getByText("Đã dừng")).toBeVisible();
  await expect.poll(async () => (await preview.boundingBox())?.width ?? 0).toBeGreaterThan(320);
  const workspace = page.locator(".blocklySvg");
  await expect(workspace).toBeVisible();
  await expect(workspace.getByText("lặp mãi", { exact: true })).toBeVisible();
  await expect(workspace.locator(".blocklyPath")).not.toHaveCount(0);
  await expect.poll(() => workspace.locator(".blocklyPath").evaluateAll((paths) =>
    paths.some((path) => path.getAttribute("fill") === "#2458DD" || getComputedStyle(path).fill === "rgb(36, 88, 221)"))).toBe(true);
  const startBlock = workspace.getByText("khi bắt đầu", { exact: true });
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
  const led = page.getByTestId("virtual-led");
  await expect(led).toHaveAttribute("data-state", "on");
  await expect(led).toHaveAttribute("data-state", "off");
  await page.getByRole("button", { name: "Dừng", exact: true }).click();
  await expect(page.getByRole("button", { name: "Chạy khối" })).toBeEnabled();
  await expect(page.getByText("Đã dừng mô phỏng.")).toBeVisible();
  await page.getByLabel("Ngôn ngữ").selectOption("javascript");
  const monaco = page.locator(".monaco-editor").first();
  await expect(monaco).toBeVisible();
  await expect(monaco.locator(".view-lines")).toContainText(/delay\(250\)/);
  await monaco.locator(".view-lines").click({ position: { x: 80, y: 9 } });
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("// retained draft");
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
  const category = page.locator(".blocklyToolboxCategory").filter({ hasText: "GPIO và LED" });
  await category.click();
  const flyout = page.locator(".blocklyToolboxFlyout");
  const scrollbar = page.locator(".blocklyToolboxFlyout + .blocklyFlyoutScrollbar");
  const block = flyout.getByText(/đọc/);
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
  const placedBlock = page.locator(".blocklySvg").getByText(/đọc/);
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

test("Rover hiện đúng khối và khóa chạy thiết bị khi chưa kết nối", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit Rover" }) });
  await board.getByRole("button", { name: "Tạo dự án với bo mạch này" }).click();
  await board.getByLabel("Tên dự án").fill("Thử Rover");
  await board.getByRole("button", { name: "Tạo và mở trình lập trình" }).click();
  await expect(page.getByRole("heading", { name: "Thử Rover" })).toBeVisible();
  await expect(page.getByRole("treeitem", { name: "Rover", exact: true })).toHaveCount(0);
  for (const name of ["Chương trình", "Vòng lặp", "Logic", "Tính toán", "Văn bản", "Biến", "Đầu vào", "GPIO và LED"]) {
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
  await expect(page.getByText("Rover mô phỏng: tiến 42%.")).toBeVisible();
  await page.getByLabel("Ngôn ngữ").selectOption("python");
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("rover.forward(42)");
  await page.getByLabel("Chế độ chạy").selectOption("hardware");
  await expect(page.getByLabel("Tốc độ baud")).toHaveValue("115200");
  await expect(page.getByText("Chưa có dữ liệu USB.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Chạy trên thiết bị" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Dừng khẩn cấp" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Chạy khối" })).toHaveCount(0);
  await page.getByLabel("Chế độ chạy").selectOption("virtual");
  await expect(page.getByRole("heading", { name: "Mô phỏng Rover" })).toBeVisible();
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

test("thu gọn mô phỏng ESP32 và theo dõi USB trong trình lập trình", async ({ page }) => {
  await page.addInitScript(() => {
    const port = Object.assign(new EventTarget(), {
      readable: new ReadableStream<Uint8Array>({ start(controller) {
        window.addEventListener("kido-test-serial", (event) => {
          controller.enqueue(new TextEncoder().encode((event as CustomEvent<string>).detail));
        });
      } }),
      writable: new WritableStream<Uint8Array>(),
      async open({ baudRate }: { baudRate: number }) {
        if (baudRate !== 115200) throw new Error("Unexpected baud rate");
      },
      async close() {},
    });
    Object.defineProperty(navigator, "serial", { value: { requestPort: async () => port } });
  });
  await page.goto("/templates");
  await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" }).getByRole("button", { name: "Dùng mẫu" }).click();
  const simulation = page.getByRole("region", { name: "Mạch mô phỏng" });
  const workspace = page.getByLabel("Không gian khối lệnh Blockly");
  await expect(simulation).toBeVisible();
  const original = (await workspace.boundingBox())!.width;
  await page.getByRole("button", { name: "Thu gọn bảng mô phỏng" }).click();
  await expect(simulation).toBeHidden();
  await expect.poll(async () => (await workspace.boundingBox())?.width ?? 0).toBeGreaterThan(original + 200);
  await page.getByRole("button", { name: "Mở bảng mô phỏng" }).click();
  await expect(simulation).toBeVisible();

  const usb = page.getByRole("region", { name: "Thiết bị thật" });
  await page.getByRole("button", { name: "Thiết bị USB" }).click();
  await expect(usb.getByRole("heading", { name: "ESP32 DevKit V1 · USB" })).toBeVisible();
  await usb.getByRole("button", { name: "Kết nối USB", exact: true }).click();
  await expect(usb.getByRole("status")).toHaveText("USB đã kết nối");
  await page.getByRole("button", { name: "Mở mô phỏng", exact: true }).click();
  await expect(simulation).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("kido-test-serial", { detail: "ESP32 ready\n" })));
  await page.getByRole("button", { name: "Thiết bị USB" }).click();
  await expect(usb.getByText("RX ESP32 ready")).toBeVisible();
  await usb.getByRole("button", { name: "Ngắt kết nối" }).click();
  await expect(usb.getByRole("status")).toHaveText("Chưa kết nối");
});

test("cài một lần để mở toàn bộ khối Rover trong một nhóm", async ({ page }) => {
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit Rover" }) });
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
});

test("hộp công cụ màn hình nhỏ nằm trên vùng kéo thả và hỗ trợ chạm", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await page.goto("/templates");
    await page.getByRole("article").filter({ hasText: "Đèn LED nhấp nháy" })
      .getByRole("button", { name: "Dùng mẫu" }).click();
    const toolbox = page.locator(".studio-blockly .blocklyToolbox");
    await expect(toolbox).toHaveAttribute("layout", "h");
    expect(await toolbox.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const category = page.getByRole("treeitem", { name: "Chương trình" });
    expect((await category.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await category.tap();
    const flyout = page.getByRole("listbox", { name: "Chương trình blocks" });
    await expect(flyout.getByRole("option", { name: /khi bắt đầu/ })).toBeVisible();
    const gpio = page.getByRole("treeitem", { name: "GPIO và LED" });
    await gpio.scrollIntoViewIfNeeded();
    await gpio.tap();
    await expect(page.getByRole("listbox", { name: "GPIO và LED blocks" })).toBeVisible();
    const workspace = page.getByLabel("Không gian khối lệnh Blockly");
    const simulator = page.getByRole("region", { name: "Mạch mô phỏng" });
    expect((await simulator.boundingBox())!.y).toBeGreaterThan((await workspace.boundingBox())!.y);
  } finally {
    await page.close();
  }
});

test("lọc bo mạch và thêm hoặc gỡ cả thư viện Rover", async ({ page }) => {
  await page.goto("/extensions");
  await page.getByLabel("Bo mạch tương thích").selectOption("esp32-s3");
  await expect(page.getByRole("heading", { name: "Thư viện Rover" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Thư viện ESP32-S3" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Thư viện ESP32 DevKit V1" })).toHaveCount(0);
  await page.getByLabel("Bo mạch tương thích").selectOption("yolobit-rover");
  await expect(page.locator('main a[href*="github.com"]')).toHaveCount(0);
  const search = page.getByPlaceholder("Tìm theo tên hoặc chức năng");
  await search.fill("https://github.com/AITT-VN/yolobit_extension_rover.git");
  await expect(page.getByText("Không tìm thấy tiện ích phù hợp.")).toBeVisible();
  await search.fill("Thư viện Rover");
  await page.getByRole("button", { name: "Thêm Thư viện Rover" }).click();
  await page.goto("/boards");
  const board = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Yolo:Bit Rover" }) });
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
