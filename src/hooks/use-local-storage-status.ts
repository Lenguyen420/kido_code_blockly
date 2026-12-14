"use client";

import { useEffect, useState } from "react";
import { openStudioDatabase } from "@/db/studio-db";
import { checkStudioApi, studioApiEnabled } from "@/services/studio-api";

export function useLocalStorageStatus() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    (studioApiEnabled ? checkStudioApi() : openStudioDatabase()).then(
      () => { if (active) setStatus("ready"); },
      () => { if (active) setStatus("error"); },
    );
    return () => { active = false; };
  }, []);

  return status;
}
