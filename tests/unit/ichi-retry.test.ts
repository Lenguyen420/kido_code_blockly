// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useEsp32Compiler } from "@/hooks/use-esp32-compiler";

const { build, write } = vi.hoisted(() => ({
  build: vi.fn(async () => []),
  write: vi.fn(async () => true),
}));
vi.mock("@/services/compiler/browser/compiler-client", () => ({
  firmwareCompilerClient: { build },
  withCompilerLock: (run: () => Promise<void>) => run(),
}));
vi.mock("@/services/device/firmware-device.service", () => ({
  FirmwareDevice: class {
    flash = write;
    async closeMonitor() {}
    async choosePort() { return new EventTarget(); }
  },
  EspIdfBootloaderError: class extends Error {},
}));

it.each(["usb", "bluetooth"])("retries only IoT provisioning over %s", async transport => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  const log = vi.fn();
  let editor!: ReturnType<typeof useEsp32Compiler>;
  function Editor() {
    editor = useEsp32Compiler("esp32-devkit-v1", log, log);
    return null;
  }
  const upload = vi.fn(async () => {});
  const configure = vi.fn<(port?: SerialPort) => Promise<void>>().mockResolvedValue(undefined);
  configure.mockRejectedValueOnce(new Error("Đã hủy đổi Device Token"))
    .mockRejectedValueOnce(new Error("Timeout"));
  const prepare = vi.fn(async () => configure);
  try {
    await act(() => root.render(createElement(Editor)));
    await act(() => editor.flash(() => ({ version: 1, startup: [], forever: [] }),
      transport === "bluetooth" ? upload : undefined, undefined, prepare));
    expect(editor.pendingConfig).toBe(transport);
    await act(() => editor.retryConfig(prepare));
    expect(editor.pendingConfig).toBe(transport);
    await act(() => editor.retryConfig(prepare));
    expect(editor.pendingConfig).toBeUndefined();
    expect(prepare).toHaveBeenCalledTimes(3);
    expect(configure.mock.calls[2][0]).toBe(configure.mock.calls[0][0]);
    expect(build).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(transport === "usb" ? 1 : 0);
    expect(upload).toHaveBeenCalledTimes(transport === "bluetooth" ? 1 : 0);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
