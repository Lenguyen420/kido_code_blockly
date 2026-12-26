// @vitest-environment jsdom
import * as Blockly from "blockly";
import { expect, it, vi } from "vitest";
import { registerBlocks } from "@/core/blockly/blocks";
import { bindIchiWifi, type IchiWifiStore } from "@/core/blockly/ichi-wifi-field";
import { ichiIoTBlocks } from "@/core/blockly/ichi-iot-fields";
import { ichiMqttEndpoint, provisionIchiFlash } from "@/core/connection/ichi-provisioning";

const menu = vi.hoisted(() => ({ div: undefined as HTMLDivElement | undefined, cleanup: undefined as (() => void) | undefined }));
vi.mock("blockly", async (load) => {
  const actual = await load<typeof Blockly>();
  return { ...actual, DropDownDiv: {
    ...actual.DropDownDiv,
    getContentDiv: () => menu.div,
    showPositionedByField: (_field: unknown, cleanup: () => void) => { menu.cleanup = cleanup; return true; },
    hideWithoutAnimation: () => { menu.cleanup?.(); menu.div?.replaceChildren(); menu.cleanup = undefined; },
  } };
});

it("edits and masks Wi-Fi on the block without serializing credentials or producing Blockly edits", () => {
  registerBlocks();
  const store: IchiWifiStore = { current: undefined };
  const workspace = new Blockly.Workspace();
  menu.div = document.createElement("div");
  document.body.append(menu.div);
  bindIchiWifi(workspace, store);
  try {
    const field = workspace.newBlock(ichiIoTBlocks.wifi).getField("WIFI")!;
    const before = Blockly.serialization.workspaces.save(workspace);
    field.showEditor();
    const [ssid, password] = menu.div.querySelectorAll("input");
    ssid.value = "test-class-network";
    password.value = "short";
    menu.div.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(store.current).toBeUndefined();
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(menu.div.querySelector('[role="alert"]')?.textContent).toContain("8–63 byte");
    password.value = "test-private-key";
    password.dispatchEvent(new Event("input", { bubbles: true }));
    expect(password.hasAttribute("aria-invalid")).toBe(false);
    const toggle = menu.div.querySelector("button[type=button]") as HTMLButtonElement;
    expect(password.type).toBe("password");
    toggle.click();
    expect(password.type).toBe("text");
    toggle.click();
    expect(password.type).toBe("password");
    menu.div.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(store.current).toEqual({ ssid: "test-class-network", password: "test-private-key" });
    expect(password.value).toBe("");
    expect(Blockly.serialization.workspaces.save(workspace)).toEqual(before);
  } finally { menu.div.remove(); workspace.dispose(); }
});

const config = { ssid: "test-class-network", password: "test-private-key",
  deviceId: "ichi-12345678-1234-1234-1234-123456789abc", endpoint: "mqtts://broker.example:8883" };

it.each([false, true])("only obtains a Device Token when the bo asks for one (%s)", async (needsToken) => {
  let commits = 0;
  const body: number[][] = [];
  const exchange = vi.fn(async (frame: Uint8Array, sensitive?: boolean) => {
    expect(sensitive).toBe(true);
    if (frame[0] === 0x70) body.push([]);
    if (frame[0] === 0x71) body.at(-1)!.push(...frame.slice(3));
    if (frame[0] === 0x72 && ++commits === 1 && needsToken) return Uint8Array.of(5, 0, 0);
    return Uint8Array.of(0, 0, 0);
  });
  const token = vi.fn(async () => "test-device-token");
  await provisionIchiFlash({ signal: new AbortController().signal, exchange }, config, token);
  expect(token).toHaveBeenCalledTimes(Number(needsToken));
  expect(commits).toBe(needsToken ? 2 : 1);
  expect(new TextDecoder().decode(Uint8Array.from(body[0]))).not.toContain("test-device-token");
  if (needsToken) expect(new TextDecoder().decode(Uint8Array.from(body[1]))).toContain("test-device-token");
});

it("never issues a token when storage is unavailable and rejects endpoints containing credentials", async () => {
  const token = vi.fn();
  const exchange = vi.fn(async () => Uint8Array.of(3, 0, 0));
  await expect(provisionIchiFlash({ signal: new AbortController().signal, exchange }, config, token)).rejects.toThrow("NVS mã hóa");
  expect(token).not.toHaveBeenCalled();
  expect(ichiMqttEndpoint("mqtts://user:password@broker.example")).toBeUndefined();
});

it("probes storage before issuing a new token, bypassing stale credentials when none are issued", async () => {
  const order: number[] = [];
  const exchange = vi.fn(async (frame: Uint8Array) => {
    order.push(frame[0]);
    return Uint8Array.of(0, 0, 0);
  });
  await provisionIchiFlash({ signal: new AbortController().signal, exchange }, config, async () => {
    expect(order).toEqual([0x74]);
    return "test-new-token";
  }, false);
  expect(order.slice(0, 2)).toEqual([0x74, 0x70]);
  expect(order.at(-1)).toBe(0x72);
});

it.each([[1, "education"], [2, "secure"]] as const)("reports storage mode %s before sending Wi-Fi", async (mode, name) => {
  const report = vi.fn();
  const exchange = vi.fn(async (frame: Uint8Array) => {
    if (frame[0] === 0x70) expect(report).toHaveBeenCalledExactlyOnceWith(name);
    return Uint8Array.of(0, mode, 0);
  });
  const token = vi.fn(async () => "unused-device-token");
  await provisionIchiFlash({ signal: new AbortController().signal, exchange }, config, token, true, report);
  expect(report).toHaveBeenCalledExactlyOnceWith(name);
  expect(token).not.toHaveBeenCalled();
});
