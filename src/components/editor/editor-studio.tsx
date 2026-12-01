"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bluetooth, Cable, Check, ChevronLeft, ChevronRight, Download, MonitorPlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { FullscreenButton } from "@/components/layout/fullscreen-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { boardProfiles } from "@/core/boards/profiles";
import type { RoverBluetoothOptions } from "@/core/connection/web-bluetooth";
import { extensionForBoard } from "@/core/extensions/manager";
import { ProgramError } from "@/core/ir/program";
import { workspaceToProgram } from "@/core/blockly/translate";
import { generateCode, textExtensions, textLanguageLabels } from "@/core/generators/generate";
import { textLanguages } from "@/core/projects/schema";
import { editorReturnHref } from "@/core/navigation/routes";
import { useLocalQuery } from "@/hooks/use-local-query";
import { useSimulator } from "@/hooks/use-simulator";
import { exportProject, projectRepository, updateProject } from "@/services/project-repository";
import { downloadText, safeName } from "@/utils/download";
import { SimulationConsole, SimulationControls, SimulatorPanel } from "@/components/simulator/simulator-panel";
import { BlocksWorkspace } from "./blocks-workspace";
import { DeviceConnectionDialog } from "./device-connection-dialog";
import { SerialMonitor } from "./serial-monitor";
import { useDeviceConnection, type DeviceTransport } from "./use-device-connection";
import type { JsonObject, Language, Project, TextLanguage } from "@/types/studio";

const MonacoSurface = dynamic(() => import("./monaco-surface"), {
  ssr: false, loading: () => <LoadingState message="Đang mở trình soạn mã…" />,
});
const languageLabels = { blocks: "Khối lệnh", ...textLanguageLabels };

export default function EditorStudio({ id }: { id: string }) {
  const returnHref = editorReturnHref(useSearchParams().get("from"));
  const load = useCallback(() => projectRepository.get(id).then((project) => project ?? null), [id]);
  const query = useLocalQuery(load);
  if (query.error) return <Feedback error message={query.error} />;
  if (query.value === undefined) return <LoadingState message="Đang tải dự án…" />;
  if (query.value === null) return <section className={panelClass + " space-y-4"}>
    <PageTitle title="Trình lập trình" description="Không tìm thấy dự án trên trình duyệt này."/>
    <Button asChild><Link href="/projects">Về danh sách dự án</Link></Button>
  </section>;
  return <EditorWorkspace key={query.value.id} initial={query.value} returnHref={returnHref} />;
}

function EditorWorkspace({ initial, returnHref }: { initial: Project; returnHref: string }) {
  const [project, setProject] = useState(initial);
  const latest = useRef(initial);
  const workspaceSnapshot = useRef<(() => JsonObject) | null>(null);
  const simulatorButton = useRef<HTMLButtonElement>(null);
  const connectionDialog = useRef<HTMLDialogElement>(null);
  const saveQueue = useRef(Promise.resolve());
  const saveRevision = useRef(0);
  const mounted = useRef(true);
  const [saveStatus, setSaveStatus] = useState("Đã lưu");
  const [message, setMessage] = useState("");
  const [showSimulation, setShowSimulation] = useState(true);
  const [showSerial, setShowSerial] = useState(false);
  const simulation = useSimulator();
  const board = boardProfiles[project.boardId];
  const device = useDeviceConnection(project.boardId, board.hardware?.baudRate ?? 115200);
  const { usb } = device;
  const usbConnected = usb.status === "connected";
  const connected = device.status === "connected";
  const connectionBusy = usb.disconnecting || device.status === "connecting" || device.status === "closing";
  const bluetooth = device.transport === "bluetooth";
  const roverBoard = project.boardId === "yolobit-rover";
  const roverBluetooth = roverBoard && bluetooth && connected;
  const canShowRoverBleLog = roverBoard && bluetooth && (connected || device.traffic.length > 0);
  const extension = extensionForBoard(project.boardId);
  const rover = extension?.manifest.id === "rover";
  const serialShown = showSerial && (connected || (bluetooth && (connectionBusy || device.traffic.length > 0)));
  const showPanel = serialShown || showSimulation;
  const language = rover && project.language !== "blocks" ? "python" : project.language;
  const roverPreview = useMemo(() => {
    if (!extension) return;
    try {
      const plan = extension.generator(project.workspace);
      return { source: plan.source };
    }
    catch (error) {
      return { source: "", error: error instanceof Error ? error.message : "Không thể tạo mã Rover.",
        blockId: error instanceof ProgramError ? error.blockId : undefined };
    }
  }, [project.workspace, extension]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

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
  function codeFor(mode: TextLanguage) {
    if (roverPreview) return roverPreview.source;
    if (project.editedCode[mode] !== undefined) return project.editedCode[mode];
    if (project.generatedCode[mode] !== undefined) return project.generatedCode[mode];
    try { return generateCode(workspaceToProgram(project.workspace), mode, project.boardId); }
    catch { return ""; }
  }
  function regenerate(mode: TextLanguage) {
    if (!window.confirm(project.editedCode[mode] !== undefined ? "Thay bản nháp bằng mã mới từ khối lệnh?" : "Tạo lại mã từ khối lệnh hiện tại?")) return;
    try {
      const code = generateCode(workspaceToProgram(latest.current.workspace), mode, project.boardId);
      const editedCode = { ...latest.current.editedCode };
      delete editedCode[mode];
      persist({ generatedCode: { ...latest.current.generatedCode, [mode]: code }, editedCode });
      setMessage("Đã tạo mã từ khối lệnh.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Không thể tạo mã."); }
  }

  const languageSelect = (
    <select aria-label="Ngôn ngữ" className={fieldClass} value={language} onChange={(event) => { setMessage(""); persist({ language: event.target.value as Language }); }}>
      {(rover ? ["blocks", "python"] as const : ["blocks", ...textLanguages] as const).map((mode) => <option key={mode} value={mode}>{languageLabels[mode]}</option>)}
    </select>
  );

  function connectDevice(transport: DeviceTransport, options?: RoverBluetoothOptions) {
    setShowSerial(true);
    device.connect(transport, options);
  }

  function toggleDevice() {
    if (connected) device.disconnect();
    else connectionDialog.current?.showModal();
  }

  function runBlocks() {
    const workspace = workspaceSnapshot.current?.() ?? latest.current.workspace;
    if (usbConnected) {
      if (simulation.running) simulation.stop();
      setShowSerial(true);
      usb.run(workspace);
    } else if (roverBluetooth) {
      if (simulation.running) simulation.stop();
      void device.runRover(workspace);
    } else {
      setShowSerial(false);
      setShowSimulation(true);
      simulation.run(workspace, project.boardId);
    }
  }

  function toggleSimulation() {
    if (serialShown) {
      setShowSerial(false);
      setShowSimulation(true);
    } else {
      setShowSimulation((visible) => !visible);
    }
  }

  function toggleSimulationFromDock() {
    toggleSimulation();
    simulatorButton.current?.focus();
  }

  const simulatorShown = !serialShown && showSimulation;
  const hardwareError = usbConnected || language === "python" ? roverPreview?.error : undefined;
  const deviceLabel = usb.disconnecting || device.status === "closing" ? "Đang ngắt kết nối…"
    : device.status === "connecting" ? "Đang kết nối…" : connected ? "Đã kết nối" : "Kết nối thiết bị";
  const canStopUsb = !connectionBusy && (usb.phase === "running" || usb.phase === "stop-unconfirmed" || (rover && usb.phase === "ready"));
  const roverBusy = device.roverPhase === "running" || device.roverPhase === "stopping";
  const canStopRover = ["ready", "running", "stop-unconfirmed"].includes(device.roverPhase);

  return <div className="flex min-w-0 flex-1 flex-col gap-3">
    <DeviceConnectionDialog dialog={connectionDialog} onConnect={connectDevice} rover={roverBoard} />
    <header className="editor-heading flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3 py-3 sm:px-4">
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
        <Button variant="outline" className="rounded-xl" onClick={() => downloadText(safeName(project.name) + ".json", exportProject(latest.current))}><Download /> Xuất dự án</Button>
      </div>
    </header>
    <div role="group" aria-label="Công cụ mô phỏng và thiết bị" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-2 max-sm:[&_button]:px-2.5">
      <SimulationControls simulator={usbConnected ? { running: usb.phase === "running", stop: usb.stop, reset: simulation.reset }
        : roverBluetooth ? { running: roverBusy, stop: device.stopRover, reset: simulation.reset } : simulation}
        onRun={runBlocks}
        runDisabled={connectionBusy || (usbConnected && usb.phase !== "ready") || (connected && bluetooth && (!roverBoard || device.roverPhase !== "ready"))}
        stopDisabled={usbConnected ? !canStopUsb : roverBluetooth ? !canStopRover : undefined} resetDisabled={usbConnected || roverBluetooth || connectionBusy} />
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {canShowRoverBleLog && !serialShown && <Button variant="outline" className="rounded-xl" onClick={() => setShowSerial(true)}>
          <Bluetooth /> Nhật ký BLE
        </Button>}
        <Button ref={simulatorButton} variant="outline" className="rounded-xl" aria-expanded={simulatorShown} aria-controls="editor-simulator" onClick={toggleSimulation}>
          <MonitorPlay /> {simulatorShown ? "Ẩn mô phỏng" : "Mở mô phỏng"}
        </Button>
        <Button variant={connected ? "default" : "outline"} className="rounded-xl" disabled={connectionBusy || roverBusy}
          aria-haspopup={!connected ? "dialog" : undefined}
          title={connected ? `Ngắt kết nối ${bluetooth ? "Bluetooth" : "USB"}` : deviceLabel} onClick={toggleDevice}>
          {connected ? <Check /> : bluetooth ? <Bluetooth /> : <Cable />} {deviceLabel}
        </Button>
      </div>
      {device.feedback.text && <div className="basis-full px-2 pb-1"><Feedback message={device.feedback.text} error={device.feedback.error} /></div>}
    </div>
    <div data-testid="editor-workspace" className={"editor-workspace grid flex-1 overflow-hidden rounded-2xl border border-border bg-card " + (showPanel ? "lg:grid-cols-[clamp(21rem,26vw,26rem)_minmax(0,1fr)]" : "lg:grid-cols-[1.65rem_minmax(0,1fr)]")}>
      <div hidden={!showPanel} className="editor-dock relative min-w-0 border-border lg:border-r">
        {serialShown && <div id="editor-serial-monitor"><SerialMonitor board={board.label} traffic={device.traffic} onClear={device.clearTraffic} bluetooth={bluetooth}
          copyLog={bluetooth && roverBoard}
          action={bluetooth && connected && (roverBoard
            ? device.roverPhase === "blocked" && <Button type="button" variant="outline" onClick={device.retryRover}>Kiểm tra lại</Button>
            : <Button type="button" variant="outline" disabled={device.pinging} onClick={() => void device.ping()}>Gửi PING</Button>)} />
          {canShowRoverBleLog && <button className="editor-dock-toggle absolute top-[40%] right-0 z-[2] grid" type="button"
            aria-label="Thu gọn nhật ký BLE" aria-controls="editor-serial-monitor" onClick={() => { setShowSerial(false); setShowSimulation(false); }}><ChevronLeft aria-hidden /></button>}
        </div>}
        <div id="editor-simulator" hidden={!simulatorShown} className="mx-auto max-w-md lg:max-w-none">
          <SimulatorPanel simulator={simulation} board={project.boardId} editor />
          <SimulationConsole logs={simulation.logs}/>
        </div>
        {simulatorShown && <button className="editor-dock-toggle absolute top-[40%] right-0 z-[2] hidden lg:grid" type="button"
          aria-label="Thu gọn bảng mô phỏng" aria-controls="editor-simulator" onClick={toggleSimulationFromDock}><ChevronLeft aria-hidden /></button>}
      </div>
      {!showPanel && <div className="editor-dock hidden items-center justify-center border-r border-border lg:flex">
        {canShowRoverBleLog ? <button className="editor-dock-toggle grid" type="button" aria-label="Mở nhật ký BLE" aria-controls="editor-serial-monitor" onClick={() => setShowSerial(true)}><ChevronRight aria-hidden /></button>
          : <button className="editor-dock-toggle grid" type="button" aria-label="Mở bảng mô phỏng" aria-controls="editor-simulator" onClick={toggleSimulationFromDock}><ChevronRight aria-hidden /></button>}
      </div>}
      <div className={"flex min-w-0 flex-col" + (!serialShown ? " order-first lg:order-none" : "")}>
        {language !== "blocks" && <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
          {languageSelect}
          {!rover && <Button variant="outline" onClick={() => regenerate(language)}>Tạo lại từ khối</Button>}
          <Button variant="ghost" onClick={() => void navigator.clipboard.writeText(codeFor(language)).then(
            () => setMessage("Đã sao chép mã."), () => setMessage("Không thể truy cập bảng tạm."))}>Sao chép mã</Button>
          <Button variant="ghost" onClick={() => downloadText(safeName(project.name) + "." + textExtensions[language], codeFor(language), "text/plain")}><Download /> Xuất mã</Button>
        </div>}
        {language !== "blocks" && <div className="space-y-1 px-3 py-2 text-xs text-muted-foreground">
                    {rover ? <p>Mã MicroPython từ Blockly · Chỉ đọc</p> :
            <p>{project.editedCode[language] !== undefined ? "Bản nháp chỉnh sửa" : "Mã tạo từ Blockly"} · Mô phỏng chạy chương trình khối.</p>}
          <Feedback message={message} />
        </div>}
        {hardwareError && <Feedback error message={hardwareError} />}
        <div className={language === "blocks" ? "flex min-w-0 flex-1 flex-col" : "hidden"}><BlocksWorkspace initial={initial.workspace} onChange={onBlocks} board={project.boardId} snapshotRef={workspaceSnapshot} blockError={usbConnected ? roverPreview?.blockId : simulation.blockError} tools={language === "blocks" ? languageSelect : null}/></div>
        {language !== "blocks" && <MonacoSurface key={language} language={language} value={codeFor(language)} readOnly={rover} onChange={(value) => {
          persist({ editedCode: { ...latest.current.editedCode, [language]: value } });
        }}/>}
      </div>
    </div>
  </div>;
}
