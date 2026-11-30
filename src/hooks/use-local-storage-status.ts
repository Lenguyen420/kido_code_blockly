"use client";

import { useEffect, useState } from "react";
import { openStudioDatabase } from "@/db/studio-db";

export function useLocalStorageStatus() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    openStudioDatabase().then(
      () => { if (active) setStatus("ready"); },
      () => { if (active) setStatus("error"); },
    );
    return () => { active = false; };
  }, []);

  return status;
}
