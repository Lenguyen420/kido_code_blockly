"use client";

import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import { useStudioTheme } from "@/hooks/use-studio-theme";
import type { TextLanguage } from "@/types/studio";

declare global {
  interface Window {
    MonacoEnvironment?: { getWorker: (moduleId: string, label: string) => Worker };
  }
}

export default function MonacoSurface({ value, language, onChange, readOnly = false }: {
  value: string; language: TextLanguage; onChange: (value: string) => void; readOnly?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const incoming = useRef({ value, onChange, language });
  const syncing = useRef(false);
  const { dark } = useStudioTheme();

  useEffect(() => { incoming.current = { value, onChange, language }; }, [value, onChange, language]);
  useEffect(() => {
    if (!container.current) return;
    window.MonacoEnvironment ??= {
      getWorker: (_moduleId, label) => label === "javascript" || label === "typescript"
        ? new Worker(new URL("./monaco-typescript.worker.ts", import.meta.url))
        : new Worker(new URL("./monaco.worker.ts", import.meta.url)),
    };
    const current = incoming.current;
    const instance = monaco.editor.create(container.current, {
      value: current.value, language: current.language, automaticLayout: true, wordWrap: "on",
      ariaLabel: "Trình soạn mã", minimap: { enabled: false }, fontSize: 14, scrollBeyondLastLine: false,
    });
    editor.current = instance;
    const subscription = instance.onDidChangeModelContent(() => {
      if (!syncing.current) incoming.current.onChange(instance.getValue());
    });
    return () => { subscription.dispose(); instance.dispose(); editor.current = null; };
  }, []);
  useEffect(() => { monaco.editor.setTheme(dark ? "vs-dark" : "vs"); }, [dark]);
  useEffect(() => {
    const instance = editor.current;
    if (!instance) return;
    if (instance.getValue() !== value) {
      syncing.current = true;
      instance.setValue(value);
      syncing.current = false;
    }
    const model = instance.getModel();
    if (model && model.getLanguageId() !== language) monaco.editor.setModelLanguage(model, language);
    instance.updateOptions({ readOnly });
  }, [language, value, readOnly]);
  return <div className="min-h-[380px] flex-1" ref={container}/>;
}
