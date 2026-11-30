"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { boardProfiles } from "@/core/boards/profiles";
import type { DeviceMode } from "@/core/boards/connection";
import { extensionForBoard } from "@/core/extensions/manager";
import { ProgramError } from "@/core/ir/program";
import { workspaceToProgram } from "@/core/blockly/translate";
import { generateCode, textExtensions, textLanguageLabels } from "@/core/generators/generate";
import { textLanguages } from "@/core/projects/schema";
import { useLocalQuery } from "@/hooks/use-local-query";
import { useSimulator } from "@/hooks/use-simulator";
import { exportProject, projectRepository, updateProject } from "@/services/project-repository";
import { downloadText, safeName } from "@/utils/download";
import { SimulationConsole, SimulationControls, SimulatorPanel } from "@/components/simulator/simulator-panel";
import { BlocksWorkspace } from "./blocks-workspace";
import { RoverHardware } from "./rover-hardware";
import type { JsonObject, Language, Project, TextLanguage } from "@/types/studio";

const MonacoSurface = dynamic(() => import("./monaco-surface"), {
  ssr: false, loading: () => <LoadingState message="Đang mở trình soạn mã…" />,
});
const languageLabels = { blocks: "Khối lệnh", ...textLanguageLabels };

export default function EditorStudio({ id }: { id: string }) {
  const load = useCallback(() => projectRepository.get(id).then((project) => project ?? null), [id]);
  const query = useLocalQuery(load);
  if (query.error) return <Feedback error message={query.error} />;
  if (query.value === undefined) return <LoadingState message="Đang tải dự án…" />;
  if (query.value === null) return <section className={panelClass + " space-y-4"}>
    <PageTitle title="Trình lập trình" description="Không tìm thấy dự án trên trình duyệt này."/>
    <Button asChild><Link href="/projects">Về danh sách dự án</Link></Button>
  </section>;
  return <EditorWorkspace key={query.value.id} initial={query.value} />;
}

function EditorWorkspace({ initial }: { initial: Project }) {
  const [project, setProject] = useState(initial);
  const latest = useRef(initial);
  const roverSnapshot = useRef<(() => JsonObject) | null>(null);
  const saveQueue = useRef(Promise.resolve());
  const saveRevision = useRef(0);
  const mounted = useRef(true);
  const [saveStatus, setSaveStatus] = useState("Đã lưu");
  const [message, setMessage] = useState("");
  const [showSimulation, setShowSimulation] = useState(true);
  const simulation = useSimulator();
  const extension = extensionForBoard(project.boardId);
  const rover = extension?.manifest.id === "rover";
  const [deviceMode, setDeviceMode] = useState<DeviceMode>("virtual");
  const hardware = rover && deviceMode === "hardware";
  const showPanel = hardware || showSimulation;
  const language = rover && project.language !== "blocks" ? "python" : project.language;
  const roverPreview = useMemo(() => {
    if (!extension) return;
    try {
      const plan = extension.generator(project.workspace);
      return { source: plan.source, required: plan.empty ? undefined : plan.required };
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

  return <div className="flex min-w-0 flex-1 flex-col gap-2">
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 py-1">
      <div className="min-w-0">
        <h1 className="break-words text-xl font-bold tracking-tight sm:text-2xl">{project.name}</h1>
        <p className="text-sm text-muted-foreground">{boardProfiles[project.boardId].label} · {saveStatus}</p>
      </div>
      <Button variant="outline" onClick={() => downloadText(safeName(project.name) + ".json", exportProject(latest.current))}><Download /> Xuất dự án</Button>
    </header>
    <div className="flex flex-wrap items-center gap-2 px-1 max-sm:[&_button]:px-2.5">
      {rover && <select aria-label="Chế độ chạy" className={fieldClass} value={deviceMode} onChange={(event) => {
        if (event.target.value === "hardware") simulation.reset();
        setDeviceMode(event.target.value as DeviceMode);
      }}>
        <option value="virtual">Chế độ mô phỏng</option>
        <option value="hardware">Chế độ thiết bị thật</option>
      </select>}
      {!hardware && <>
        <SimulationControls simulator={simulation} onRun={() => {

          setShowSimulation(true);
          simulation.run(roverSnapshot.current?.() ?? latest.current.workspace, project.boardId);
        }} />
        <Button variant="outline" aria-pressed={showSimulation} aria-controls="editor-simulator" onClick={() => setShowSimulation(!showSimulation)}>
          <Workflow /> {showSimulation ? "Ẩn mô phỏng" : "Mạch mô phỏng"}
        </Button>
      </>}
    </div>
    <div data-testid="editor-workspace" className={"grid flex-1 overflow-hidden rounded-xl border border-border bg-card " + (showPanel ? "lg:grid-cols-[clamp(21rem,27vw,30rem)_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)]")}>
      {hardware ? <div className="min-w-0 border-b border-border lg:border-r lg:border-b-0">
        <RoverHardware required={roverPreview?.required} getWorkspace={() => roverSnapshot.current?.()} />
      </div> : <div id="editor-simulator" hidden={!showSimulation} className={"min-w-0 border-border lg:border-r lg:border-b-0 " + (language === "blocks" ? "border-t lg:border-t-0" : "border-b")}>
        <div className="mx-auto max-w-md lg:max-w-none">
          <SimulatorPanel simulator={simulation} board={project.boardId}/>
          <SimulationConsole logs={simulation.logs}/>
        </div>
      </div>}
      <div className={"flex min-w-0 flex-col" + (language === "blocks" && !hardware ? " order-first lg:order-none" : "")}>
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
        {roverPreview?.error && <Feedback error message={roverPreview.error} />}
        <div className={language === "blocks" ? "flex min-w-0 flex-1 flex-col" : "hidden"}><BlocksWorkspace initial={initial.workspace} onChange={onBlocks} board={project.boardId} snapshotRef={rover ? roverSnapshot : undefined} blockError={roverPreview?.blockId ?? simulation.blockError} tools={language === "blocks" ? languageSelect : null}/></div>
        {language !== "blocks" && <MonacoSurface key={language} language={language} value={codeFor(language)} readOnly={rover} onChange={(value) => {
          persist({ editedCode: { ...latest.current.editedCode, [language]: value } });
        }}/>}
      </div>
    </div>
  </div>;
}
