import { expect, it, vi } from "vitest";
import * as Blockly from "blockly";
import { workspaceToProgram } from "@/core/blockly/translate";
import { registerBlocks, toolbox } from "@/core/blockly/blocks";
import { generateCode, generateEspIdfProgram } from "@/core/generators/generate";
import { runProgram } from "@/core/runtime/interpreter";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { extensionCatalog, extensionForBoard, extensionInstalled, extensionToolbox, setExtensionInstalled } from "@/core/extensions/manager";
import type { JsonObject } from "@/types/studio";
import { generateYolobitProgram } from "@/core/extensions/rover/generator";
import { homebitBlocks, homebitEspPins, homebitToolbox } from "@/core/extensions/homebit-v3/blocks";

it("keeps saved Rover hex colors and uses Vietnamese labels for preset values", () => {
  registerBlocks();
  const workspace = new Blockly.Workspace();
  try {
    const block = Blockly.serialization.blocks.append({ type: "kido_rover_rgb", fields: { COLOR: "#12ab34" } }, workspace);
    const color = block.getField("COLOR")!;
    expect(color.getText()).toBe("Màu #12AB34");
    expect(block.getFieldValue("COLOR")).toBe("#12AB34");
    color.setValue("#ffff00");
    expect(color.getText()).toBe("Vàng");
    expect(Blockly.serialization.blocks.save(block)?.fields?.COLOR).toBe("#FFFF00");
    const all = workspace.newBlock("kido_rover_rgb_all");
    const array = workspace.newBlock("kido_rover_rgb_array");
    expect(all.getField("COLOR")?.getText()).toBe("Xanh da trời");
    expect(array.getField("COLOR6")?.getText()).toBe("Tắt");
  } finally {
    workspace.dispose();
  }
});

it("filters the static catalog and installs and removes Rover features as one library", () => {
  for (const board of ["esp32-devkit-v1", "esp32-s3"] as const) {
    expect(extensionCatalog(board).map(({ id }) => id)).toEqual([board, "homebit-v3"]);
    expect(setExtensionInstalled(["signals"], "rover", true, board)).toEqual(["signals"]);
  }
  const selection = setExtensionInstalled(["signals", "rover-servo"], "rover", true, "yolobit-rover");
  expect(extensionInstalled("rover", selection)).toBe(true);
  expect(extensionToolbox(selection, "yolobit-rover").map(({ name }) => name)).toEqual(["Rover"]);
  expect(extensionInstalled("rover", ["rover-servo"])).toBe(true);
  expect(extensionToolbox(["rover-servo"], "yolobit-rover")).toEqual(extensionToolbox(selection, "yolobit-rover"));
  expect(extensionToolbox(selection, "esp32-s3").map(({ name }) => name)).toEqual(["ESP32-S3"]);
  const removed = setExtensionInstalled(selection, "rover", false, "yolobit-rover");
  expect(removed).toEqual(["signals"]);
  expect(extensionInstalled("rover", removed)).toBe(false);
  expect(extensionToolbox(removed, "yolobit-rover")).toEqual([]);
  const roverToolbox = toolbox([], "yolobit-rover");
  const esp32Toolbox = toolbox([], "esp32-devkit-v1");
  const names = ["Cơ bản", "Ngõ vào", "GPIO", "Âm nhạc", "LED", "Bluetooth", "ICHI IOT", "Vòng lặp", "Logic", "Biến", "Tính toán", "Chữ viết"];
  for (const boardToolbox of [roverToolbox, esp32Toolbox]) {
    expect(boardToolbox.contents.map((item) => "name" in item && item.name)).toEqual(names);
  }
  const shared = (items: typeof roverToolbox.contents) => items.filter((item) => !("name" in item && (item.name === "GPIO" || item.name === "Bluetooth")));
  expect(shared(roverToolbox.contents)).toEqual(shared(esp32Toolbox.contents));
  expect(roverToolbox.contents).toContainEqual(expect.objectContaining({
    name: "Âm nhạc", contents: expect.arrayContaining([expect.objectContaining({ type: "kido_music_tone" })]),
  }));
  const s3Toolbox = toolbox([], "esp32-s3");
  expect(toolbox([], "esp32-c3")).toEqual(s3Toolbox);
  for (const [boardToolbox, pin] of [[esp32Toolbox, 34], [s3Toolbox, 4]] as const) {
    expect(boardToolbox.contents).toContainEqual(expect.objectContaining({ name: "GPIO", contents: expect.arrayContaining([
      expect.objectContaining({ type: "kido_adc_read", fields: { PIN: pin } }),
    ]) }));
  }
  const contents = extensionForBoard("yolobit-rover")?.toolbox.contents ?? [];
  expect(contents.filter(({ kind }) => kind === "label").map((item) => "text" in item && item.text))
    .toEqual(["Di chuyển", "Servo", "Cảm biến", "Đèn LED", "Điều khiển hồng ngoại"]);
  expect(contents.filter(({ kind }) => kind === "block")).toHaveLength(20);
});

it("loads the default Yolo:Bit hardware blocks and generates their MicroPython", () => {
  registerBlocks();
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
      type: "kido_start", inputs: { BODY: { block: {
        type: "controls_if", inputs: {
          IF0: { block: { type: "kido_yolo_button", fields: { BUTTON: "b" } } },
          DO0: { block: {
            type: "kido_yolo_image", fields: { IMAGE: "HEART" }, next: { block: {
              type: "kido_yolo_tone", next: { block: { type: "kido_yolo_clear" } },
            } },
          } },
        },
      } } },
    }] } }, workspace);
    const saved = Blockly.serialization.workspaces.save(workspace) as JsonObject;
    const plan = generateYolobitProgram(saved);
    expect(plan.dependencies).toEqual([]);
    expect(plan.source).toContain("if _kido_yolo.button_b.is_pressed():");
    expect(plan.source).toContain("_kido_yolo.display.show(_kido_yolo.Image.HEART)");
    expect(plan.source).toContain("music.pitch(440, 250)");
    expect(plan.source).toContain("_kido_yolo.display.clear()");
  } finally { workspace.dispose(); }
});

it("deserializes each shared flyout block with its default fields and shadows", () => {
  registerBlocks();
  const instance = new Blockly.Workspace();
  try {
    for (const group of toolbox([], "yolobit-rover").contents) {
      if (!("contents" in group) || !group.contents.length || group.kind !== "category") continue;
      for (const item of group.contents) {
        if (!("type" in item) || typeof item.type !== "string") continue;
        const saved = { type: item.type, fields: item.fields, inputs: item.inputs, extraState: item.extraState };
        expect(Blockly.serialization.blocks.append(saved, instance).type).toBe(item.type);
      }
    }
  } finally { instance.dispose(); }
});

it.each([["NEQ", "NE"], ["LTE", "LE"], ["GTE", "GE"]])("translates the stock Blockly comparison %s", (choice, op) => {
  registerBlocks();
  const instance = new Blockly.Workspace();
  try {
    Blockly.serialization.blocks.append({
      type: "kido_start",
      inputs: { BODY: { block: {
        type: "controls_if",
        inputs: { IF0: { block: {
          type: "logic_compare", fields: { OP: choice }, inputs: {
            A: { block: { type: "math_number", fields: { NUM: 26 } } },
            B: { block: { type: "math_number", fields: { NUM: 30 } } },
          },
        } } },
      } } },
    }, instance);
    const saved = Blockly.serialization.workspaces.save(instance) as JsonObject;
    expect(workspaceToProgram(saved).startup[0]).toMatchObject({ kind: "if", test: { kind: "compare", op } });
  } finally { instance.dispose(); }
});

it("executes and emits the shared timer, list loop and LED matrix program", async () => {
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_esp_matrix", fields: { PIN: 23, LAYOUT: "ROWS" } },
    { type: "kido_start", inputs: { BODY: { block: {
      type: "kido_timer_reset", next: { block: {
        type: "kido_each", fields: { NAME: "v2" }, inputs: {
          LIST: { block: { type: "lists_create_with", extraState: { itemCount: 2 }, inputs: {
            ADD0: { shadow: { type: "math_number", fields: { NUM: 3 } } },
            ADD1: { shadow: { type: "math_number", fields: { NUM: 4 } } },
          } } },
          BODY: { block: {
            type: "kido_log", inputs: { VALUE: { block: { type: "kido_variable", fields: { NAME: "v2" } } } },
            next: { block: { type: "kido_loop_flow" } },
          } },
        }, next: { block: { type: "kido_display_pattern", fields: { A0: "TRUE", E4: "TRUE" } } },
      } },
    } } } },
  ] } };
  const program = workspaceToProgram(workspace);
  const log = vi.fn(), matrix = vi.fn();
  await runProgram(program, { signal: new AbortController().signal, light: () => 50, write: vi.fn(), log, matrix });
  expect(log.mock.calls).toEqual([["3"]]);
  expect(matrix.mock.lastCall?.[0]).toEqual([0xff0000, ...Array(23).fill(0), 0xff0000]);
  const native = generateEspIdfProgram(program, "esp32-devkit-v1");
  expect(native).toContain("KidoMatrix<23, false>");
  expect(native).toContain('_kido_matrix.pattern(std::string_view(');

  const yoloWorkspace = structuredClone(workspace);
  (yoloWorkspace.blocks as { blocks: JsonObject[] }).blocks.shift();
  const rover = generateYolobitProgram(yoloWorkspace).source;
  expect(rover).toContain("for v2 in [3, 4]:");
  expect(rover).toContain('_kido_yolo.Image("10000:00000:00000:00000:00001")');
});

it("dispatches shared BLE events through each board's transport", () => {
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [{
    type: "kido_ble_event", fields: { TRIGGER: "number" }, inputs: {
      BODY: { block: {
        type: "kido_ble_send_number", inputs: { VALUE: { block: { type: "kido_ble_event_number" } } },
      } },
    },
  }] } };
  expect(generateYolobitProgram(workspace, { persistent: true }).source).toContain('_kido_ble.on_receive_msg("number"');
  const code = generateEspIdfProgram(workspaceToProgram(workspace), "esp32-devkit-v1");
  expect(code).toContain("void khi_nhan_bluetooth(const KidoBleValue& _kido_packet)");
  expect(code).toContain("khi_nhan_bluetooth(kido_ble_value(_kido_message.text()));");
  expect(code).toContain("kido_ble_send_value(_kido_packet.value)");
  expect(code).toContain("kido_ble_start();");
  expect(code).toContain("kido_ble_receive(_kido_message)");
});

it("installs the two ESP32 libraries independently and preserves shared legacy selections", () => {
  const legacy = ["network", "rover-sensors"] as const;
  const installed = setExtensionInstalled(["rover-sensors"], "esp32-devkit-v1", true, "esp32-devkit-v1");
  expect(installed).toEqual(["rover-sensors", "esp32-devkit-v1"]);
  expect(extensionToolbox(installed, "esp32-s3")).toEqual([]);
  expect(extensionInstalled("esp32-devkit-v1", legacy)).toBe(true);
  expect(extensionInstalled("esp32-s3", legacy)).toBe(true);
  const onlyS3 = setExtensionInstalled(legacy, "esp32-devkit-v1", false, "esp32-devkit-v1");
  expect(onlyS3).toEqual(["rover-sensors", "esp32-s3"]);
  expect(extensionToolbox(onlyS3, "esp32-devkit-v1")).toEqual([]);
  expect(extensionToolbox(onlyS3, "esp32-s3").map(({ name }) => name)).toEqual(["ESP32-S3"]);
  const [group] = extensionToolbox(installed, "esp32-devkit-v1");
  expect(group.name).toBe("ESP32 DevKit V1");
  expect(group.contents.filter(({ kind }) => kind === "label").map((item) => "text" in item && item.text))
    .toEqual(["PWM và servo", "Động cơ", "Wi-Fi và IoT mẫu", "Toán mở rộng", "Logic mở rộng"]);
  expect(group.contents.filter(({ kind }) => kind === "block")).toHaveLength(9);
  expect(extensionCatalog("yolobit").map(({ id }) => id)).toEqual(["rover", "homebit-v3"]);
  expect(setExtensionInstalled([], "esp32-devkit-v1", true, "esp32-s3")).toEqual([]);
  expect(setExtensionInstalled([], "esp32-s3", true, "yolobit-rover")).toEqual([]);
});

it("loads every HOME:BIT V3 block and generates Python with only the required drivers", () => {
  registerBlocks();
  const instance = new Blockly.Workspace();
  try {
    for (const { type } of homebitBlocks) expect(instance.newBlock(type).type).toBe(type);
    const fan = instance.newBlock("kido_homebit_fan");
    const pin = fan.getField("PIN") as Blockly.FieldDropdown;
    expect(pin.getValue()).toBe("10");
    expect(pin.getOptions().slice(0, 11).map(([label]) => label)).toEqual([
      "P0", "P1", "P2", "P3", "P4", "P6", "P10", "P13", "P14", "P15", "P16",
    ]);
    expect(pin.getOptions().slice(11, 14).map(([label]) => label)).toEqual(["GPIO 0", "GPIO 1", "GPIO 2"]);
    expect(homebitToolbox.contents.map(({ type }) => type).slice(0, 9)).toEqual([
      "kido_homebit_light", "kido_homebit_ir_event", "kido_homebit_ir_button", "kido_homebit_ir_received",
      "kido_homebit_ir_clear", "kido_homebit_fire", "kido_homebit_fan", "kido_homebit_rgb", "kido_homebit_motion",
    ]);
  } finally { instance.dispose(); }

  const enabled = setExtensionInstalled(["signals"], "homebit-v3", true, "yolobit");
  expect(extensionToolbox(enabled, "yolobit").map(({ name }) => name)).toEqual(["HOME:BIT V3"]);
  expect(setExtensionInstalled(enabled, "homebit-v3", false, "yolobit")).toEqual(["signals"]);
  expect(extensionToolbox(enabled, "esp32-devkit-v1").map(({ name }) => name)).toEqual(["ESP32 DevKit V1", "HOME:BIT V3"]);

  const block = (type: string) => ({ type });
  const commands = homebitBlocks.filter(({ type }) => !type.endsWith("_event")).map((definition) => {
    const value = block(definition.type);
    return "output" in definition ? { type: "kido_log", inputs: { VALUE: { block: value } } } : value;
  });
  const sequence = commands.reduceRight<JsonObject | undefined>((next, command) => ({ ...command, ...(next ? { next: { block: next } } : {}) }), undefined)!;
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_start", inputs: { BODY: { block: sequence } } },
    { type: "kido_homebit_ir_event", fields: { PIN: "1", VARIABLE: "v2" } },
  ] } };
  const plan = generateYolobitProgram(workspace, { persistent: true });
  expect(plan.usesRover).toBe(false);
  expect(plan.dependencies.sort()).toEqual(["homebit3_dht20.py", "homebit3_ir_receiver.py", "homebit3_lcd1602.py", "homebit3_rgbled.py"]);
  expect(plan.source).toContain("while True:");
  expect(plan.source).toContain("_kido_home_rgb_14.show(0, (255, 0, 0))");
  expect(plan.source).toContain("v2 = _kido_code");
  expect(plan.source.match(/ = IR_RX\(/g)).toHaveLength(1);
  expect(plan.source).not.toContain("from rover import");
  expect(() => generateYolobitProgram({ blocks: { languageVersion: 0, blocks: [
    { type: "kido_homebit_ir_event", fields: { PIN: "10;broken", VARIABLE: "v2" } },
  ] } })).toThrow("Tùy chọn thư viện không hợp lệ.");
  expect(() => generateYolobitProgram({ blocks: { languageVersion: 0, blocks: [
    { type: "kido_homebit_ir_event", fields: { PIN: "1" } }, { type: "kido_rover_ir_event" },
  ] } })).toThrow("cùng dùng Timer(3)");
});

it("installs HOME:BIT once and generates native code with each ESP32 board's GPIO defaults", () => {
  const installed = setExtensionInstalled([], "homebit-v3", true, "yolobit");
  for (const board of ["esp32-devkit-v1", "esp32-s3", "esp32-c3"] as const) {
    expect(extensionCatalog(board).map(({ id }) => id)).toContain("homebit-v3");
    const [group] = extensionToolbox(installed, board);
    expect(group.name).toBe("HOME:BIT V3");
    const defaults = homebitEspPins[board];
    const items = group.contents.filter((item) => item.kind === "block") as unknown as JsonObject[];
    const event = items.find((item) => item.type === "kido_homebit_ir_event")!;
    const i2c = items.find((item) => item.type === "kido_homebit_esp_i2c")!;
    const commands = items.slice(2).filter((item) => item !== event).map(({ type, fields, inputs }): JsonObject => {
      const block = { type, ...(fields ? { fields } : {}), ...(inputs ? { inputs } : {}) };
      return homebitBlocks.some((definition) => definition.type === type && "output" in definition)
        ? { type: "kido_log", inputs: { VALUE: { block } } } : block;
    });
    const body = commands.reduceRight<JsonObject | undefined>((next, command) => next ? { ...command, next: { block: next } } : command, undefined)!;
    const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
      { type: "kido_esp_buzzer", fields: { PIN: defaults.buzzer } },
      { type: i2c.type, fields: i2c.fields },
      { type: event.type, fields: event.fields, inputs: { BODY: { block: { type: "kido_log", inputs: {
        VALUE: { block: { type: "kido_variable" } },
      } } } } },
      { type: "kido_start", inputs: { BODY: { block: body } } },
    ] } };
    expect(isSupportedWorkspace(workspace)).toBe(true);
    const source = generateEspIdfProgram(workspaceToProgram(workspace), board);
    expect(source).toContain(`KidoHomebitI2c<${defaults.sda}, ${defaults.scl}, 33>`);
    expect(source).toContain(`KidoHomebitRgb<${defaults.rgb}>`);
    expect(source).toContain(`KidoHomebitIr<${defaults.ir}>`);
    expect(source).toContain("_kido_home_bus.measure();");
    expect(source).toContain("_kido_home_bus.display(");
    expect(source).toContain(`kido_signal<${defaults.fan}, kido_live::pwm>`);
    expect(source).toContain("v1 = _kido_home_code;");
    expect(source).toContain(`kido_play_tone<${defaults.buzzer}>`);
  }
});

it("routes each NEC A/B/C command to the DevKit GPIO25 output in the standalone program", () => {
  const input = (block: JsonObject) => ({ block });
  const write = (value: JsonObject): JsonObject => ({ type: "kido_gpio_write", fields: { PIN: 25 }, inputs: { VALUE: input(value) } });
  const on = (value: boolean): JsonObject => ({ type: "logic_boolean", fields: { BOOL: value ? "TRUE" : "FALSE" } });
  const matches = (button: string): JsonObject => ({
    type: "logic_compare", fields: { OP: "EQ" }, inputs: {
      A: input({ type: "kido_variable", fields: { NAME: "v1" } }),
      B: input({ type: "kido_homebit_ir_button", fields: { BUTTON: button } }),
    },
  });
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_start", inputs: { BODY: input({
      type: "kido_gpio_mode", fields: { PIN: 25, MODE: "OUTPUT" }, next: input(write(on(false))),
    }) } },
    { type: "kido_homebit_ir_event", fields: { PIN: "G15", VARIABLE: "v1" }, inputs: { BODY: input({
      type: "controls_if", extraState: { elseIfCount: 2 }, inputs: {
        IF0: input(matches("A")), DO0: input(write(on(true))),
        IF1: input(matches("B")), DO1: input(write(on(false))),
        IF2: input(matches("C")), DO2: input(write({
          type: "logic_negate", inputs: { BOOL: input({ type: "kido_gpio_read", fields: { PIN: 25 } }) },
        })),
      },
    }) } },
  ] } };
  const source = generateEspIdfProgram(workspaceToProgram(workspace), "esp32-devkit-v1");
  expect(source).toContain("KidoHomebitIr<15> _kido_home_ir;");
  expect(source).toMatch(/void khi_bat_dau\(\) \{\s+kido_mode<25, GPIO_MODE_OUTPUT>\(\);\s+kido_write<25>\(false\);/);
  expect(source).toMatch(/void khi_nhan_hong_ngoai\(int _kido_home_code\) \{\s+v1 = _kido_home_code;/);
  expect(source).toMatch(/_kido_home_ir\.get\(\); _kido_home_code >= 0\) \{\s+_kido_home_ir\.clear\(\);\s+khi_nhan_hong_ngoai\(_kido_home_code\);/);
  expect(source).toMatch(/void kido_run_program\(\) \{[^}]+if \(!bai_hoc\.khoi_tao_phan_cung\(\)\) return;\s+bai_hoc\.khi_bat_dau\(\);\s+while \(kido_live::persistent_enabled\(\)\) \{\s+bai_hoc\.doc_hong_ngoai\(\);/);
  expect(source).toMatch(/v1 == 69\.0\)\) \{\s+kido_write<25>\(true\);/);
  expect(source).toMatch(/v1 == 70\.0\)\) \{\s+kido_write<25>\(false\);/);
  expect(source).toMatch(/v1 == 71\.0\)\) \{\s+kido_write<25>\(\(!\(kido_read<25>\(\)\)\)\);/);
});

it("normalizes stock Blockly control blocks into a Rover program and rejects hidden input branches", () => {
  const workspace = (state: JsonObject): JsonObject => ({
    blocks: { languageVersion: 0, blocks: [{
      type: "kido_start", inputs: { BODY: { block: {
        type: "controls_repeat_ext", inputs: {
          TIMES: { shadow: { type: "math_number", fields: { NUM: 2 } } },
          DO: { block: {
            type: "controls_if", extraState: state, inputs: {
              IF0: { shadow: { type: "logic_boolean", fields: { BOOL: "FALSE" } } },
              IF1: { block: { type: "kido_rover_line", fields: { INDEX: "2" } } },
              DO1: { block: { type: "kido_rover_stop" } },
              ELSE: { block: { type: "kido_log", inputs: { VALUE: { shadow: { type: "text", fields: { TEXT: "Chào" } } } } } },
            },
          } },
        },
      } } },
    }] },
  });
  const project = workspace({ hasElse: true, elseIfCount: 1 });
  const rover = extensionForBoard("yolobit-rover")!;
  expect(isSupportedWorkspace(project)).toBe(true);
  expect(rover.generator(project).source).toContain("for _ in range(2):\n        if False:");
  expect(rover.generator(project).source).toContain("if (rover.read_line_sensors(2) == 1):");
  expect(rover.generator(project).source).toContain('print("Chào")');
  expect(rover.generator(project).required).toEqual(["read_line_sensors"]);
  expect(rover.runtime.prepareSimulation(project)).toEqual(rover.generator(project).program);
  expect(isSupportedWorkspace(workspace({ elseIfCount: 1 }))).toBe(false);
  expect(isSupportedWorkspace(workspace({ hasElse: true, elseIfCount: 90_000 }))).toBe(false);
});

it("generates and simulates standard arithmetic on ESP32", async () => {
  const number = (NUM: number) => ({ shadow: { type: "math_number", fields: { NUM } } });
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [{
    type: "kido_start", inputs: { BODY: { block: { type: "kido_log", inputs: { VALUE: { block: {
      type: "math_arithmetic", fields: { OP: "POWER" }, inputs: { A: number(-2), B: number(2) },
    } } } } } },
  }] } };
  const program = workspaceToProgram(workspace);
  const log = vi.fn();
  await runProgram(program, { signal: new AbortController().signal, log, write: vi.fn(), light: () => 0 });
  expect(log).toHaveBeenCalledWith("4");
  expect(generateCode(program, "javascript", "esp32-s3")).toContain("((-2) ** (2))");
  expect(generateCode(program, "python", "esp32-s3")).toContain("((-2) ** (2))");
  expect(generateCode(program, "cpp", "esp32-s3")).toContain("pow(-2, 2)");
});
