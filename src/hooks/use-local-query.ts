"use client";

import { useCallback, useEffect, useState } from "react";

export function useLocalQuery<T>(load: () => Promise<T>, externalRevision = 0) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ value?: T; error?: string }>({});
  useEffect(() => {
    let active = true;
    load().then(
      (value) => { if (active) setResult({ value }); },
      (error: unknown) => { if (active) setResult({ error: error instanceof Error ? error.message : "Không thể đọc dữ liệu." }); },
    );
    return () => { active = false; };
  }, [load, revision, externalRevision]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return { ...result, reload };
}
