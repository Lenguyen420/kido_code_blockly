"use client";

import * as Blockly from "blockly";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Hand, Maximize2, Plus, Redo2, Undo2, X, ZoomIn, ZoomOut } from "lucide-react";
import { registerBlocks, toolbox } from "@/core/blockly/blocks";
import { setIchiBlockStreams } from "@/core/blockly/ichi-iot-blocks";
import { bindIchiWifi, type IchiWifiStore } from "@/core/blockly/ichi-wifi-field";
import type { IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { createBlockDragSounds } from "@/core/blockly/drag-sounds";
import { blocklyCategoryColors, darkBlocklyTheme, lightBlocklyTheme } from "@/core/blockly/theme";
import type { ExtensionId } from "@/core/extensions/catalog";
import { workspaceExtensions } from "@/core/extensions/manager";
import { useStudioTheme } from "@/hooks/use-studio-theme";
import { useStudioPreferences } from "@/stores/studio-preferences";
import { ExtensionCatalog } from "@/components/extensions/extension-panel";
import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/studio-ui";
import { getIchiGuest, onIchiSessionInvalidated, resumeIchiGuest } from "@/services/ichi-api";
import { ichiDatastreams, ichiProjectLinks } from "@/services/ichi-repository";
import type { BoardId, JsonObject } from "@/types/studio";

export function BlocksWorkspace({ initial, onChange, blockError, tools, board, snapshotRef, iotProjectId, onIchiStreams, ichiWifi }: {
  snapshotRef?: RefObject<(() => JsonObject) | null>;
  initial: JsonObject; onChange: (workspace: JsonObject) => void; blockError?: string; tools?: ReactNode; board: BoardId; iotProjectId?: string;
  onIchiStreams?: (streams: readonly IchiBlockStream[]) => void;
  ichiWifi?: IchiWifiStore;
}) {
  const host = useRef<HTMLDivElement>(null);
  const workspace = useRef<Blockly.WorkspaceSvg | null>(null);
  const initialState = useRef(initial);
  const extensionDialog = useRef<HTMLDialogElement>(null);
  const [showCatalog, setShowCatalog] = useState(false);
  const [error, setError] = useState("");
  const [projectExtensions, setProjectExtensions] = useState<ExtensionId[]>([]);
  const extensions = useStudioPreferences((state) => state.extensions);
  const firstToolbox = useRef(extensions);
  const { dark } = useStudioTheme();
  const firstTheme = useRef(dark ? darkBlocklyTheme : lightBlocklyTheme);

  useEffect(() => {
    if (!host.current) return;
    registerBlocks();
    const surface = host.current;
    const compact = surface.clientWidth < 500;
    const instance = Blockly.inject(surface, {
      toolbox: toolbox(firstToolbox.current, board), theme: firstTheme.current, renderer: "zelos", horizontalLayout: false, sounds: false, media: "/blockly-media/",
      modalInputs: false,
      move: { scrollbars: true, drag: true, wheel: false },
      zoom: { wheel: true, startScale: compact ? 0.76 : 0.9, minScale: 0.3, maxScale: 1.8 },
      grid: { spacing: 28, length: 2, colour: "var(--workspace-grid)", snap: false },
    });
    workspace.current = instance;
    if (ichiWifi) bindIchiWifi(instance, ichiWifi);
    const widget = Blockly.WidgetDiv.getDiv();
    const viewport = window.visualViewport;
    const updateInputPosition = () => {
      if (!widget || !viewport) return;
      widget.style.setProperty("--studio-input-x", `${viewport.offsetLeft + viewport.width / 2}px`);
      widget.style.setProperty("--studio-input-y", `${viewport.offsetTop + viewport.height / 2}px`);
      widget.style.setProperty("--studio-input-viewport-width", `${viewport.width}px`);
    };
    updateInputPosition();
    viewport?.addEventListener("resize", updateInputPosition);
    viewport?.addEventListener("scroll", updateInputPosition);
    let loadError = "";
    try { Blockly.serialization.workspaces.load(initialState.current, instance); }
    catch { loadError = "Không thể hiển thị các khối trong tệp này. Dữ liệu gốc vẫn được giữ."; }
    instance.clearUndo();
    const snapshot = () => Blockly.serialization.workspaces.save(instance) as JsonObject;
    if (snapshotRef && !loadError) snapshotRef.current = snapshot;
    const sounds = createBlockDragSounds();
    surface.addEventListener("pointerdown", sounds.unlock, true);
    surface.addEventListener("pointerup", sounds.unlock, true);
    surface.addEventListener("keydown", sounds.unlock, true);
    const listener = (event: Blockly.Events.Abstract) => {
      if (event instanceof Blockly.Events.BlockDrag && event.isStart !== undefined) sounds.play(event.isStart);
      if (!event.isUiEvent && event.type !== Blockly.Events.FINISHED_LOADING) {
        onChange(snapshot());
      }
    };
    // Load events are queued. Avoid saving while Blockly is still restoring the original state.
    const listening = window.setTimeout(() => {
      if (loadError) setError(loadError);
      else instance.addChangeListener(listener);
      setProjectExtensions(workspaceExtensions(new Set(instance.getAllBlocks().map(({ type }) => type)), board));
    }, 0);
    const observer = new ResizeObserver(() => Blockly.svgResize(instance));
    observer.observe(surface);
    return () => {
      window.clearTimeout(listening);
      observer.disconnect();
      viewport?.removeEventListener("resize", updateInputPosition);
      viewport?.removeEventListener("scroll", updateInputPosition);
      surface.removeEventListener("pointerdown", sounds.unlock, true);
      surface.removeEventListener("pointerup", sounds.unlock, true);
      surface.removeEventListener("keydown", sounds.unlock, true);
      sounds.dispose();
      if (snapshotRef?.current === snapshot) snapshotRef.current = null;
      instance.dispose();
      workspace.current = null;
    };
  }, [onChange, board, snapshotRef, ichiWifi]);

  useEffect(() => {
    const instance = workspace.current;
    const projectId = iotProjectId;
    if (!instance || !projectId) return;
    let request = 0;
    const setStreams = (streams: readonly IchiBlockStream[]) => {
      setIchiBlockStreams(instance, streams, true);
      onIchiStreams?.(streams);
    };
    const clear = () => { request++; setStreams([]); };
    const load = async () => {
      const current = ++request;
      try {
        const { guestId } = await resumeIchiGuest();
        if (current !== request) return;
        const link = await ichiProjectLinks.get(projectId);
        if (current !== request || guestId !== getIchiGuest()?.guestId) return;
        const streams = link ? await ichiDatastreams.list(link.deviceId) : [];
        if (current === request && guestId === getIchiGuest()?.guestId) {
          setStreams(streams.map(({ virtualPin, name, dataType, direction }) => ({ virtualPin, name, dataType, direction })));
        }
      } catch {
        if (current === request) clear();
      }
    };
    const refresh = () => { clear(); void load(); };
    const stop = onIchiSessionInvalidated(clear);
    refresh();
    window.addEventListener("focus", refresh);
    return () => { request++; stop(); window.removeEventListener("focus", refresh); };
  }, [board, iotProjectId, onChange, onIchiStreams, snapshotRef]);

  useEffect(() => {
    workspace.current?.updateToolbox(toolbox([...extensions, ...projectExtensions], board));
  }, [extensions, projectExtensions, board]);
  useEffect(() => { workspace.current?.setTheme(dark ? darkBlocklyTheme : lightBlocklyTheme); }, [dark]);
  useEffect(() => { workspace.current?.highlightBlock(blockError ?? null); }, [blockError]);

  return <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="space-y-1.5 border-b border-border bg-muted px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {tools}
        <Button variant="outline" className="min-h-11 rounded-xl text-primary" aria-haspopup="dialog" onClick={() => {
          setShowCatalog(true);
          extensionDialog.current?.showModal();
        }}><Plus /> Khối lệnh mở rộng</Button>
        <div role="toolbar" aria-label="Công cụ khối lệnh" className="ml-auto flex flex-wrap gap-0.5 [&_button]:size-11 [&_button:hover]:bg-card">
          <Button variant="ghost" size="icon" aria-label="Hoàn tác" onClick={() => workspace.current?.undo(false)}><Undo2 /></Button>
          <Button variant="ghost" size="icon" aria-label="Làm lại" onClick={() => workspace.current?.undo(true)}><Redo2 /></Button>
          <Button variant="ghost" size="icon" aria-label="Phóng to" onClick={() => workspace.current?.zoomCenter(1)}><ZoomIn /></Button>
          <Button variant="ghost" size="icon" aria-label="Thu nhỏ" onClick={() => workspace.current?.zoomCenter(-1)}><ZoomOut /></Button>
          <Button variant="ghost" size="icon" aria-label="Vừa màn hình" onClick={() => workspace.current?.zoomToFit()}><Maximize2 /></Button>
        </div>
      </div>
      <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <Hand className="size-4 shrink-0 text-primary" aria-hidden />
        Chọn nhóm, rồi kéo khối vào vùng lưới.
      </p>
    </div>
    <dialog ref={extensionDialog} onClose={() => setShowCatalog(false)} aria-labelledby="editor-extension-title"
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(44rem,calc(100%-2rem))] overflow-auto rounded-2xl border border-border bg-background p-4 text-foreground shadow-xl backdrop:bg-black/55 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id="editor-extension-title" className="text-lg font-bold">Khối lệnh mở rộng</h2>
        <Button variant="ghost" size="icon" aria-label="Đóng danh mục tiện ích" onClick={() => extensionDialog.current?.close()}><X /></Button>
      </div>
      {showCatalog && <ExtensionCatalog board={board} focusSearch projectExtensions={projectExtensions} />}
    </dialog>
    <Feedback message={error} error />
    <div ref={host} aria-label="Không gian khối lệnh Blockly" style={blocklyCategoryColors as CSSProperties} className="studio-blockly relative min-h-[420px] w-full flex-1 lg:min-h-0" />
  </div>;
}
