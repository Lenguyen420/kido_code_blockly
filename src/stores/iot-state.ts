"use client";

import { create } from "zustand";

let channel: BroadcastChannel | undefined;
export const useIoTState = create<{ revision: number }>(() => ({ revision: 0 }));

function bumpRevision() {
  useIoTState.setState(({ revision }) => ({ revision: revision + 1 }));
}

export function publishIoTChange() {
  bumpRevision();
  channel?.postMessage("changed");
}

export function watchIoTCrossTab() {
  if (typeof BroadcastChannel === "undefined") return;
  const connection = new BroadcastChannel("kido-local-iot");
  connection.onmessage = bumpRevision;
  channel = connection;
  return () => {
    connection.close();
    if (channel === connection) channel = undefined;
  };
}
