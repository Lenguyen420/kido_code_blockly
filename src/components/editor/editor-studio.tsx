"use client";

import { isYolobit } from "@/core/boards/yolobit";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, Bluetooth, Cable, Check, Download, Settings2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { FullscreenButton } from "@/components/layout/fullscreen-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { boardProfiles } from "@/core/boards/profiles";
import { kidoBleProgram } from "@/core/connection/ble-protocol";
import { live } from "@/core/connection/esp32-live";
import { ichiEducationWarning, type IchiStorageMode } from "@/core/connection/ichi-provisioning";
import { KidoUsbConnection } from "@/core/connection/kido-usb";
import { hasIchiIoTBlocks } from "@/core/blockly/translate";
import { ichiIoTBlocks } from "@/core/blockly/ichi-iot-fields";
import type { IchiWifi } from "@/core/blockly/ichi-wifi-field";
import { compilerLabels } from "@/configs/compiler.config";
import type { DeviceTransport } from "@/core/boards/connection";
import { generateYolobitProgram } from "@/core/extensions/rover/generator";
import { yolobitKits } from "@/core/extensions/yolobit-kits";
import { extensionInstalled } from "@/core/extensions/manager";
import { useStudioPreferences } from "@/stores/studio-preferences";
import { ProgramError } from "@/core/ir/program";
import { textExtensions, textLanguageLabels } from "@/core/generators/generate";
import { textLanguages } from "@/core/projects/schema";
import { editorReturnHref, studioRoutes } from "@/core/navigation/routes";
import { iotProjectHref } from "@/core/iot/routes";
import type { IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { useLocalQuery } from "@/hooks/use-local-query";
import { useEsp32Compiler } from "@/hooks/use-esp32-compiler";
import { useSimulator } from "@/hooks/use-simulator";
import { exportWorkspaceFirmwareSource, generateWorkspaceCode, generateWorkspaceFromCpp, getWorkspaceCodePreview, workspaceToFirmwareProgram, workspaceToProgram } from "@/services/generator/code-generator.service";
import { exportProject, projectRepository, updateProject } from "@/services/project-repository";
import { prepareIchiFlashProvisioning, waitForIchiOnline, type IchiFlashToken } from "@/services/device/ichi-flash-provisioning";
import { onIchiSessionInvalidated } from "@/services/ichi-api";
import { downloadText, safeName } from "@/utils/download";
import { SimulationControls } from "@/components/simulator/simulator-panel";
import { ActivityLog } from "./activity-log";
import { BlocksWorkspace } from "./blocks-workspace";
import { DeviceConnectionDialog } from "./device-connection-dialog";
import { IchiProvisioningDialog } from "./ichi-provisioning-dialog";
import { useDeviceConnection } from "./use-device-connection";
import { useEsp32Live } from "./use-esp32-live";
import type { JsonObject, Language, Project, TextLanguage } from "@/types/studio";
import type { LogActivity, LogEntry } from "@/types/activity";
import type { Esp32Compiler } from "@/types/compiler.types";

const MonacoSurface = dynamic(() => import("./monaco-surface"), {
  ssr: false, loading: () => <LoadingState message="Đang mở trình soạn mã…" />,
});
const languageLabels = { blocks: "Khối lệnh", ...textLanguageLabels };

export default function EditorStudio({ id, iotEnabled, mqttEndpoint }: { id: string; iotEnabled: boolean; mqttEndpoint?: string }) {
  const returnHref = editorReturnHref(useSearchParams().get("from"));
  const load = useCallback(() => projectRepository.get(id).then((project) => project ?? null), [id]);
  const query = useLocalQuery(load);
  if (query.error) return <Feedback error message={query.error} />;
  if (query.value === undefined) return <LoadingState message="Đang tải dự án…" />;
  if (query.value === null) return <section className={panelClass + " space-y-4"}>
    <PageTitle title="Trình lập trình" description="Không tìm thấy dự án."/>
    <Button asChild><Link href="/projects">Về danh sách dự án</Link></Button>
  </section>;
  return <EditorWorkspace key={query.value.id} initial={query.value} returnHref={returnHref} iotEnabled={iotEnabled} mqttEndpoint={mqttEndpoint} />;
}

function EditorWorkspace({ initial, returnHref, iotEnabled, mqttEndpoint }: {
  initial: Project; returnHref: string; iotEnabled: boolean; mqttEndpoint?: string;
}) {
  const [project, setProject] = useState(initial);
  const latest = useRef(initial);
  const workspaceSnapshot = useRef<(() => JsonObject) | null>(null);
  const ichiWifi = useRef<IchiWifi | undefined>(undefined);
  const ichiFlashToken = useRef<IchiFlashToken | undefined>(undefined);
  const onlineCheck = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const stop = onIchiSessionInvalidated(() => {
      ichiFlashToken.current = undefined;
      onlineCheck.current?.abort();
    });
    return () => {
      stop();
      onlineCheck.current?.abort();
    };
  }, [project.id]);
  const connectionDialog = useRef<HTMLDialogElement>(null);
  const driverInput = useRef<HTMLInputElement>(null);
  const saveQueue = useRef(Promise.resolve());
  const saveRevision = useRef(0);
  const mounted = useRef(true);
  const [saveStatus, setSaveStatus] = useState("Đã lưu");
  const [message, setMessage] = useState("");
  const [cppImportError, setCppImportError] = useState("");
  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const [bleText, setBleText] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [logWidth, setLogWidth] = useState(350);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const logId = useRef(0);
  const pendingEntries = useRef<LogEntry[]>([]);
  const logFrame = useRef<number | null>(null);
  const appendLog = useCallback<LogActivity>((text, level = "Info") => {
    if (!mounted.current) return;
    pendingEntries.current.push({ id: ++logId.current, time: new Date(), text, level });
    if (pendingEntries.current.length > 4000) pendingEntries.current.splice(0, 1000);
    logFrame.current ??= requestAnimationFrame(() => {
      const batch = pendingEntries.current;
      pendingEntries.current = [];
      logFrame.current = null;
      setEntries((items) => [...items, ...batch].slice(-3000));
    });
  }, []);
  const log = useCallback<LogActivity>((text, level) => {
    if (level && level !== "Info") appendLog(text, level);
  }, [appendLog]);
  const logInfo = useCallback((text: string) => appendLog(text, "Info"), [appendLog]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (logFrame.current !== null) cancelAnimationFrame(logFrame.current);
      logFrame.current = null;
      pendingEntries.current = [];
    };
  }, []);
  const simulation = useSimulator(appendLog);
  const board = boardProfiles[project.boardId];
  const device = useDeviceConnection(project.boardId, board.hardware?.baudRate ?? 115200, log);
  const esp32 = useEsp32Compiler(project.boardId, log, logInfo);
  const { usb } = device;
  const usbConnected = usb.status === "connected";
  const connected = device.status === "connected";
  const connectionBusy = usb.disconnecting || device.status === "connecting" || device.status === "closing";
  const bluetooth = device.transport === "bluetooth";
  const kidoUsb = device.transport === "usb-kido";
  const roverBoard = isYolobit(project.boardId);
  const roverBluetooth = roverBoard && bluetooth && connected;
  const liveConnected = !roverBoard && connected && (kidoUsb || bluetooth);
  const liveRuntime = useEsp32Live(project.boardId, appendLog);
  const installedExtensions = useStudioPreferences((state) => state.extensions);
  const hasDrivers = roverBoard && yolobitKits.some(({ entry }) => extensionInstalled(entry.id, installedExtensions));
  const { language } = project;
  const [ichiStreams, setIchiStreams] = useState<readonly IchiBlockStream[]>([]);
  const readOnlyCode = roverBoard && language !== "cpp";
  const draft = language === "blocks" || readOnlyCode ? undefined : project.editedCode[language];
  const code = useMemo<{ source: string; requiresAdapter?: boolean; error?: string }>(() => {
    if (language === "blocks") return { source: "" };
    if (draft !== undefined) return { source: draft };
    try { return getWorkspaceCodePreview(project.workspace, language, project.boardId, ichiStreams); }
    catch (error) { return { source: "", error: error instanceof Error ? error.message : "Không thể tạo mã." }; }
  }, [draft, ichiStreams, language, project.boardId, project.workspace]);
  const roverPreview = useMemo(() => {
    if (!roverBoard || !usbConnected) return;
    try {
      generateYolobitProgram(project.workspace, { legacyRover: project.boardId === "yolobit-rover", persistent: true });
    }
    catch (error) {
      return { error: error instanceof Error ? error.message : "Không thể tạo mã Rover.",
        blockId: error instanceof ProgramError ? error.blockId : undefined };
    }
  }, [project.workspace, project.boardId, roverBoard, usbConnected]);
  const { text: connectionFeedback, error: connectionError } = device.feedback;
  useEffect(() => {
    if (device.status === "connected") log(`Đã mở kết nối ${device.transport === "bluetooth" ? "Bluetooth" : "USB"}.`, "Success");
  }, [device.status, device.transport, log]);
  useEffect(() => {
    if (connectionFeedback && connectionError) log(connectionFeedback, "Error");
  }, [connectionFeedback, connectionError, log]);

  const persist = useCallback((patch: Partial<Project>) => {
    latest.current = { ...latest.current, ...patch };
    setProject(latest.current);
    setSaveStatus("Đang lưu…");
    const revision = ++saveRevision.current;
    saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
      try {
        await updateProject(initial.id, patch);
        if (mounted.current && revision === saveRevision.current) setSaveStatus("Đã lưu");
      } catch {
        if (mounted.current && revision === saveRevision.current) setSaveStatus("Lỗi lưu dữ liệu");
      }
    });
  }, [initial.id]);
  const onBlocks = useCallback((workspace: JsonObject) => persist({ workspace }), [persist]);
  const currentWorkspace = () => workspaceSnapshot.current?.() ?? latest.current.workspace;
  function regenerate(mode: TextLanguage) {
    if (draft !== undefined && !window.confirm("Thay bản nháp bằng mã mới từ khối lệnh?")) return;
    try {
      const workspace = currentWorkspace();
      const source = generateWorkspaceCode(workspace, mode, project.boardId, ichiStreams);
      const editedCode = { ...latest.current.editedCode };
      delete editedCode[mode];
      persist({ workspace, generatedCode: { ...latest.current.generatedCode, [mode]: source }, editedCode });
      setMessage("Đã tạo mã từ khối lệnh.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Không thể tạo mã."); }
  }

  function regenerateBlocks() {
    setMessage("");
    setCppImportError("");
    const { editedCode, boardId } = latest.current;
    const source = editedCode.cpp;
    if (source === undefined) {
      persist({ language: "blocks" });
      return;
    }
    const previousWorkspace = currentWorkspace();
    try {
      const generated = getWorkspaceCodePreview(previousWorkspace, "cpp", boardId, ichiStreams);
      if (source === generated.source) {
        persist({ language: "blocks" });
        return;
      }
    } catch {
      // An incomplete existing workspace can still be replaced by a valid C++ sketch.
    }
    try {
      const workspace = generateWorkspaceFromCpp(source, boardId);
      const previousBlocks = (previousWorkspace.blocks as JsonObject | undefined)?.blocks;
      if (Array.isArray(previousBlocks) && previousBlocks.length &&
          !window.confirm("Thay các khối hiện tại bằng khối tạo từ mã C++? Bản nháp C++ vẫn được giữ.")) return;
      persist({ workspace, language: "blocks" });
      setWorkspaceVersion((version) => version + 1);
      setMessage("Đã tạo khối từ mã C++.");
    } catch (error) {
      setCppImportError(error instanceof Error ? error.message : "Không thể tạo khối từ mã C++.");
    }
  }

  const blockProgram = () => workspaceToFirmwareProgram(currentWorkspace(), ichiStreams);

  function exportSource() {
    try {
      const source = exportWorkspaceFirmwareSource(currentWorkspace(), project.boardId, ichiStreams);
      downloadText(safeName(project.name) + "." + esp32.compiler + ".cpp", source, "text/plain");
      log(`Đã xuất mã nguồn cho ${compilerLabels[esp32.compiler]}.`, "Success");
    } catch (error) {
      log(error instanceof Error ? error.message : "Không thể xuất mã nguồn.", "Error");
    }
  }

  const languageSelect = (
    <select aria-label="Ngôn ngữ" className={fieldClass} value={language} onChange={(event) => {
      const nextLanguage = event.target.value as Language;
      setMessage("");
      setCppImportError("");
      persist(language === "blocks" ? { language: nextLanguage, workspace: currentWorkspace() } : { language: nextLanguage });
    }}>
      {(["blocks", ...textLanguages] as const).map((mode) => <option key={mode} value={mode}>{languageLabels[mode]}</option>)}
    </select>
  );

  function connectDevice(transport: DeviceTransport) {
    device.connect(transport);
  }

  function toggleDevice() {
    if (connected) device.disconnect();
    else if (esp32.connected) void esp32.disconnect();
    else connectionDialog.current?.showModal();
  }

  function runBlocks() {
    const workspace = workspaceSnapshot.current?.() ?? latest.current.workspace;
    if (liveConnected && hasIchiIoTBlocks(workspace)) {
      log("Dự án ICHI IOT cần chạy trên firmware của ESP32. Chọn Nạp chương trình để nạp qua Bluetooth hoặc USB.", "Warning");
      return;
    }
    if (usbConnected) {
      if (simulation.running) simulation.stop();
      usb.run(workspace);
    } else if (roverBluetooth) {
      if (simulation.running) simulation.stop();
      void device.runRover(workspace);
    } else if (liveConnected) {
      if (simulation.running) simulation.stop();
      void liveRuntime.run(device.liveConnection, () => workspaceToProgram(workspace));
    } else {
      simulation.run(workspace, project.boardId);
    }
  }

  function resetBlocks() {
    if (liveConnected) {
      void liveRuntime.finish(device.liveConnection, live.reset);
      return;
    }
    simulation.reset();
    log("Đã đặt lại chương trình khối.");
  }

  function resizeLog(width: number) {
    setLogWidth(Math.max(240, Math.min(600, width)));
  }

  function clearLog() {
    pendingEntries.current = [];
    setEntries([]);
  }

  function ichiPreparation(afterFlash = false) {
    const wifi = ichiWifi.current;
    return wifi && hasIchiIoTBlocks(currentWorkspace(), ichiIoTBlocks.wifi) ? async (signal: AbortSignal) => {
      const configure = await prepareIchiFlashProvisioning(project.id, wifi, mqttEndpoint, signal, ichiFlashToken, () =>
        window.confirm("Bo chưa có token của thiết bị này. Đổi Device Token sẽ ngắt kết nối bo đang dùng token cũ. Tiếp tục?"));
      return async (port: SerialPort | undefined) => {
        signal.throwIfAborted();
        logInfo("Đang gửi cấu hình Ichi IoT vào bo…");
        const reportMode = (mode: IchiStorageMode) => {
          if (mode === "education") log(ichiEducationWarning, "Warning");
          if (mode === "secure") logInfo("Secure Mode · Cấu hình Ichi IoT dùng NVS mã hóa.");
        };
        const provisioningStarted = Date.now();
        let deviceId: string;
        if (port) {
          const usbProvisioning = new KidoUsbConnection(project.boardId, { status() {}, traffic() {} });
          try {
            if (!await usbProvisioning.connect(port)) throw new Error("Không mở lại được cổng USB để cấu hình Ichi IoT.");
            deviceId = await configure(usbProvisioning.liveConnection(), reportMode);
          } finally { await usbProvisioning.disconnect(); }
        } else deviceId = await configure(device.provisioningConnection(logInfo, afterFlash), reportMode);
        log("ESP32 đã xác nhận cấu hình Ichi IoT.", "Success");
        if (signal.aborted) return;
        const check = new AbortController();
        onlineCheck.current = check;
        logInfo("Đang chờ ESP32 kết nối Ichi IoT…");
        const onSlow = () => logInfo("ESP32 kết nối chậm. Đang tiếp tục kiểm tra Wi-Fi và MQTT trong tối đa 2 phút kể từ khi gửi cấu hình.");
        void waitForIchiOnline(deviceId, check.signal, onSlow, provisioningStarted).then(online => {
          if (check.signal.aborted) return;
          if (online === "paused") log("Kết nối MQTT đang bị chặn. Chọn Cho phép kết nối lại trên Dashboard.", "Warning");
          else if (online) log("Ichi IoT · Thiết bị đã trực tuyến.", "Success");
          else log("Chưa xác nhận được thiết bị trực tuyến. Kiểm tra Wi-Fi và kết nối MQTT.", "Warning");
        });
      };
    } : undefined;
  }

  function retryIchiConfig() {
    setCollapsed(false);
    const prepare = ichiPreparation();
    if (!prepare) {
      log("Hãy nhập SSID và mật khẩu trên khối Wi-Fi rồi thử lại cấu hình IoT.", "Warning");
      return;
    }
    if (esp32.pendingConfig === "bluetooth" && !(connected && bluetooth)) {
      log("Hãy kết nối lại Bluetooth với bo vừa nạp rồi thử lại cấu hình IoT.", "Warning");
      return;
    }
    onlineCheck.current?.abort();
    void esp32.retryConfig(prepare);
  }

  function flashProgram() {
    onlineCheck.current?.abort();
    setCollapsed(false);
    if (roverBoard) {
      if (simulation.running) simulation.stop();
      const workspace = currentWorkspace();
      if (usbConnected) void usb.uploadRover(workspace);
      else void device.uploadRover(workspace);
      return;
    }
    const prepare = ichiPreparation(true);
    if (connected && bluetooth) {
      const upload = device.firmwareUploader();
      if (!upload) {
        log("Bo chưa hỗ trợ Bluetooth OTA. Ngắt Bluetooth, nạp firmware mới qua USB một lần rồi kết nối lại.", "Warning");
        return;
      }
      void esp32.flash(blockProgram, upload, undefined, prepare);
    } else {
      void esp32.flash(blockProgram, undefined, liveConnected && kidoUsb ? device.releaseLiveUsb : undefined, prepare);
    }
  }

  function chooseFlashPort() {
    setCollapsed(false);
    void esp32.connect();
  }

  const hardwareError = roverPreview?.error;
  const usbUnverified = usbConnected && ["idle", "checking", "blocked"].includes(usb.phase);
  const bleChecking = roverBluetooth && ["idle", "checking"].includes(device.roverPhase);
  const bleBlocked = roverBluetooth && device.roverPhase === "blocked";
  const connectionVerified = connected && !usbUnverified && !bleChecking && !bleBlocked;
  const deviceLabel = usb.disconnecting || device.status === "closing" ? "Đang ngắt kết nối…"
    : device.status === "connecting" ? "Đang kết nối…"
    : usbUnverified ? (usb.phase === "blocked" ? "USB chưa xác minh" : "Đang kiểm tra MicroPython…")
    : bleChecking ? "Đang kiểm tra Bluetooth…"
    : bleBlocked ? "Bluetooth chưa xác minh"
    : connected ? "Đã kết nối"
    : esp32.connected ? "Đã chọn cổng USB nạp" : "Kết nối thiết bị";
  const canStopUsb = !connectionBusy && (usb.phase === "running" || usb.phase === "stop-unconfirmed" || (roverBoard && usb.phase === "ready"));
  const roverBusy = device.roverPhase === "running" || device.roverPhase === "stopping";
  const roverUploading = usb.phase === "uploading" || device.roverPhase === "uploading";
  const roverUploadDisabled = connectionBusy || (usbConnected ? usb.phase !== "ready" : roverBluetooth && device.roverPhase !== "ready");
  const canStopRover = ["ready", "running", "stop-unconfirmed"].includes(device.roverPhase);

  return <div className="flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0">
    <DeviceConnectionDialog dialog={connectionDialog} onConnect={connectDevice} onChooseFlashPort={chooseFlashPort} rover={roverBoard} />
    <header className="editor-heading flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3 py-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Button asChild variant="outline" size="icon" className="rounded-xl text-primary">
          <Link href={returnHref} replace aria-label="Quay lại" title="Quay lại"><ArrowLeft aria-hidden /></Link>
        </Button>
        <div className="min-w-0">
          <h1 className="break-words text-xl font-black tracking-tight sm:text-2xl">{project.name}</h1>
          <p className="text-xs font-semibold text-muted-foreground sm:text-sm">{board.label} · {saveStatus}</p>
        </div>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <ThemeToggle />
        <FullscreenButton />
        {iotEnabled && !roverBoard && <IchiProvisioningDialog projectId={project.id} connected={liveConnected}
          disabled={!!esp32.busy || connectionBusy || liveRuntime.busy || device.pinging || device.bleSending}
          connection={device.provisioningConnection} chooseConnection={() => connectionDialog.current?.showModal()} />}
        <Button asChild variant="outline" className="rounded-xl">
          <Link href={iotEnabled ? iotProjectHref(project.id) : studioRoutes.iot.href} target="_blank" rel="noopener noreferrer" aria-label="Mở Ichi IoT Dashboard (tab mới)">
            <studioRoutes.iot.icon aria-hidden /> Ichi IoT Dashboard
          </Link>
        </Button>
        {iotEnabled && <Button asChild variant="outline" size="icon" className="rounded-xl">
          <Link href={iotProjectHref(project.id, true)} target="_blank" rel="noopener noreferrer" aria-label="Thiết lập liên kết IoT (tab mới)" title="Thiết lập liên kết IoT">
            <Settings2 aria-hidden />
          </Link>
        </Button>}
        {!roverBoard && <Button variant="outline" className="rounded-xl" onClick={exportSource}><Download /> Xuất mã nguồn</Button>}
        <Button variant="outline" className="rounded-xl" onClick={() => downloadText(safeName(project.name) + ".json", exportProject(latest.current))}><Download /> Xuất dự án</Button>
      </div>
    </header>
    <div role="group" aria-label="Công cụ lập trình và thiết bị" className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-2 max-sm:[&_button]:px-2.5">
      <SimulationControls simulator={usbConnected ? { running: usb.phase === "running", stop: usb.stop, reset: resetBlocks }
        : roverBluetooth ? { running: roverBusy, stop: device.stopRover, reset: resetBlocks }
        : liveConnected ? { running: liveRuntime.busy, stop: () => liveRuntime.finish(device.liveConnection, live.stop), reset: resetBlocks }
        : { ...simulation, reset: resetBlocks }}
        onRun={runBlocks}
        runDisabled={!!esp32.busy || connectionBusy || liveRuntime.busy || (usbConnected && usb.phase !== "ready") ||
          (roverBluetooth && device.roverPhase !== "ready") || (liveConnected && (device.pinging || device.bleSending))}
        stopDisabled={usbConnected ? !canStopUsb : roverBluetooth ? !canStopRover : liveConnected ? liveRuntime.stopping || !!esp32.busy || device.pinging || device.bleSending : undefined}
        resetDisabled={usbConnected || roverBluetooth || connectionBusy || liveRuntime.stopping ||
          (liveConnected && (!!esp32.busy || device.pinging || device.bleSending))} />
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {hasDrivers && usbConnected && <>
          <Button variant="outline" className="rounded-xl" disabled={usb.phase !== "ready"} onClick={() => driverInput.current?.click()}>
            <Upload /> Cài driver .py
          </Button>
          <input ref={driverInput} type="file" multiple accept=".py" aria-label="Tệp driver .py" hidden onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            setCollapsed(false);
            void usb.installDrivers(files);
          }} />
        </>}
        {roverBoard ? <Button className="rounded-xl" disabled={roverUploadDisabled}
          onClick={flashProgram}><Upload /> {roverUploading ? "Đang nạp chương trình…" : "Nạp chương trình"}</Button> : <>
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            Trình biên dịch
            <select className={fieldClass} value={esp32.compiler} disabled={!!esp32.busy}
              onChange={(event) => esp32.select(event.target.value as Esp32Compiler)}>
              <option value="esp-idf">{compilerLabels["esp-idf"]}</option>
              <option value="platformio">{compilerLabels.platformio}</option>
            </select>
          </label>
          <Button className="rounded-xl" disabled={!!esp32.busy || connectionBusy || liveRuntime.busy || (connected && !bluetooth && !kidoUsb) || device.pinging || device.bleSending}
            onClick={flashProgram}><Upload /> {esp32.bootNotice ? "Đang chờ BOOT/RST…" : esp32.busy === "flash" ? "Đang xử lý nạp…" : "Nạp chương trình"}</Button>
          {(esp32.pendingConfig || esp32.busy === "configure") && <Button className="rounded-xl"
            disabled={!!esp32.busy || connectionBusy || liveRuntime.busy || device.pinging || device.bleSending || (esp32.pendingConfig === "usb" && connected)}
            onClick={retryIchiConfig}>{esp32.busy === "configure" ? "Đang cấu hình IoT…" : "Thử lại cấu hình IoT"}</Button>}
          {esp32.retry && <Button variant="outline" className="rounded-xl" disabled={!!esp32.busy || connected || connectionBusy}
            onClick={flashProgram}>Nạp lại với nút BOOT</Button>}
        </>}
        <Button variant={connectionVerified || esp32.connected ? "default" : "outline"} className="rounded-xl" disabled={connectionBusy || roverBusy || roverUploading || !!esp32.busy}
          aria-haspopup={!connected && !esp32.connected ? "dialog" : undefined}
          aria-description={connected && bluetooth ? device.bleDeviceName : undefined}
          title={connected ? `Ngắt kết nối ${bluetooth ? "Bluetooth" : "USB"}` : esp32.connected ? "Bỏ chọn cổng USB nạp" : deviceLabel} onClick={toggleDevice}>
          {connectionVerified || esp32.connected ? <Check /> : bluetooth ? <Bluetooth /> : <Cable />} {deviceLabel}
          {connected && bluetooth && device.bleDeviceName && <span className="max-w-28 truncate" aria-hidden="true">{device.bleDeviceName}</span>}
        </Button>
      </div>
      {collapsed && connectionFeedback && <div className="basis-full px-2 pb-1"><Feedback message={connectionFeedback} error={connectionError} /></div>}
    </div>
    <div data-testid="editor-workspace" style={{ "--log-width": collapsed ? "2.5rem" : `min(${logWidth}px, 45%)` } as CSSProperties}
      className="editor-workspace grid flex-1 overflow-hidden rounded-2xl border border-border bg-card lg:min-h-0 lg:grid-cols-[var(--log-width)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <div className="relative flex min-h-0 min-w-0 flex-col">
        <ActivityLog entries={entries} clear={clearLog} collapsed={collapsed} notice={esp32.bootNotice} progress={esp32.progress} toggle={() => setCollapsed((value) => !value)}
          action={<>
            {simulation.running && <div className="flex items-center gap-2" aria-label="Nút mô phỏng">
              {(["a", "b"] as const).map((button) => <Button key={button} type="button" variant="outline" className="h-8 px-3"
                aria-label={`Nút mô phỏng ${button.toUpperCase()}`}
                onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); simulation.setButton(button, true); }}
                onLostPointerCapture={() => simulation.setButton(button, false)}
                onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") simulation.setButton(button, true); }}
                onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") simulation.setButton(button, false); }}
                onBlur={() => simulation.setButton(button, false)}>{button.toUpperCase()}</Button>)}
            </div>}
            {simulation.matrix && <div role="img" aria-label="Ma trận LED mô phỏng 5×5" className="grid grid-cols-5 gap-1 rounded-md bg-slate-900 p-1.5">
              {simulation.matrix.map((color, index) => <span key={index} className="size-2 rounded-sm"
                style={{ backgroundColor: color ? "#" + color.toString(16).padStart(6, "0") : "#334155" }} />)}
            </div>}
            {(esp32.connected || esp32.monitoring || (bluetooth && connected && !roverBoard)) && <Button type="button" variant="outline" className="h-8 px-2 text-xs" disabled={!!esp32.busy}
              onClick={() => void esp32.toggleMonitor()}>{esp32.monitoring ? "Đóng Serial Monitor" : "Mở Serial Monitor"}</Button>}
            {(bluetooth || kidoUsb) && connected && (roverBoard
            ? device.roverPhase === "blocked" && <Button type="button" variant="outline" className="h-8 px-2 text-xs" onClick={device.retryRover}>Kiểm tra lại</Button>
            : <>
              <Button type="button" variant="outline" className="h-8 px-2 text-xs" disabled={!!esp32.busy || liveRuntime.busy || device.pinging || device.bleSending} onClick={() => void device.ping()}>Gửi PING</Button>
              {device.bleProgramAvailable && <form className="flex min-w-0 grow items-center gap-2 py-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  void device.sendBleText(bleText).then((sent) => { if (sent) setBleText(""); });
                }}>
                <input className={`${fieldClass} min-w-0 flex-1`} aria-label="Văn bản BLE" placeholder="Văn bản BLE"
                  maxLength={kidoBleProgram.maxBytes} value={bleText} onChange={(event) => setBleText(event.target.value)}
                  disabled={liveRuntime.busy || device.bleSending} />
                <Button type="submit" variant="outline" className="h-8 px-2 text-xs"
                  disabled={!!esp32.busy || liveRuntime.busy || !bleText || device.bleSending || device.pinging}>Gửi BLE</Button>
              </form>}
            </>)}</>} />
        {!collapsed && <div role="separator" aria-label="Thay đổi chiều rộng nhật ký" aria-controls="editor-activity-log"
          aria-orientation="vertical" aria-valuemin={240} aria-valuemax={600} aria-valuenow={logWidth} tabIndex={0}
          className="absolute inset-y-0 -right-1 z-10 hidden w-2 touch-none cursor-col-resize hover:bg-primary/40 focus-visible:bg-primary/40 lg:block"
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0;
            resizeLog(event.clientX - left);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            resizeLog(logWidth + (event.key === "ArrowLeft" ? -20 : 20));
          }} />}
      </div>
      <div className="order-first flex min-h-0 min-w-0 flex-col lg:order-none">
        {language !== "blocks" && <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
          {languageSelect}
          {!readOnlyCode && <Button variant="outline" onClick={() => regenerate(language)}>Tạo lại từ khối</Button>}
          {language === "cpp" && <Button variant="outline" disabled={!code.source.trim()} onClick={regenerateBlocks}>Tạo khối từ C++</Button>}
          <Button variant="ghost" disabled={!!code.error} onClick={() => void navigator.clipboard.writeText(code.source).then(
            () => setMessage("Đã sao chép mã."), () => setMessage("Không thể truy cập bảng tạm."))}>Sao chép mã</Button>
          <Button variant="ghost" disabled={!!code.error} onClick={() => downloadText(safeName(project.name) + "." + textExtensions[language], code.source, "text/plain")}><Download /> Xuất mã</Button>
        </div>}
        {language !== "blocks" && <div className="space-y-1 px-3 py-2 text-xs text-muted-foreground">
          <p>{draft !== undefined ? "Bản nháp chỉnh sửa" : "Mã tạo từ Blockly"}
            {readOnlyCode ? " · Chỉ đọc" : " · Mô phỏng chạy chương trình khối."}</p>
          {language === "cpp" && <p>Tạo khối từ mã Arduino có setup, loop, GPIO, delay, điều kiện và vòng lặp cơ bản.</p>}
          {code.requiresAdapter && <p>Bản xem trước cần triển khai API phần cứng Kido để chạy trên thiết bị.</p>}
          {code.error && <Feedback error message={code.error} />}
          {language === "cpp" && <Feedback error message={cppImportError} />}
          <Feedback message={message} />
        </div>}
        {hardwareError && <Feedback error message={hardwareError} />}
        {language === "blocks" && message && <div className="px-3 py-2"><Feedback message={message} /></div>}
        <div className={language === "blocks" ? "flex min-h-0 min-w-0 flex-1 flex-col" : "hidden"}><BlocksWorkspace key={workspaceVersion} initial={project.workspace} onChange={onBlocks} board={project.boardId} iotProjectId={iotEnabled ? project.id : undefined} ichiWifi={iotEnabled ? ichiWifi : undefined} onIchiStreams={setIchiStreams} snapshotRef={workspaceSnapshot} blockError={usbConnected ? roverPreview?.blockId : liveConnected ? liveRuntime.blockError : simulation.blockError} tools={language === "blocks" ? languageSelect : null}/></div>
        {language !== "blocks" && <MonacoSurface key={language} language={language} value={code.source} readOnly={readOnlyCode || (language !== "cpp" && !!code.error)} onChange={(value) => {
          if (language === "cpp") setCppImportError("");
          persist({ editedCode: { ...latest.current.editedCode, [language]: value } });
        }}/>}
      </div>
    </div>
  </div>;
}
