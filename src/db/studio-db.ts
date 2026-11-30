import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Ack, Command, Dashboard, Device, JsonValue, Project, Telemetry } from "@/types/studio";

export interface StudioSchema extends DBSchema {
  projects: {
    key: string;
    value: Project;
    indexes: { "by-updated-at": string };
  };
  devices: { key: string; value: Device };
  dashboards: { key: string; value: Dashboard };
  telemetry: {
    key: string;
    value: Telemetry;
    indexes: { "by-channel-time": [string, string, string] };
  };
  commands: {
    key: string;
    value: Command & { ack?: Ack };
    indexes: { "by-device-time": [string, string] };
  };
  settings: { key: string; value: { key: string; value: JsonValue } };
}

export const STUDIO_DB_NAME = "kido-code-studio";
export const STUDIO_DB_VERSION = 1;
let connection: Promise<IDBPDatabase<StudioSchema>> | undefined;

export function openStudioDatabase() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Trình duyệt không hỗ trợ IndexedDB."));
  }

  connection ??= openDB<StudioSchema>(STUDIO_DB_NAME, STUDIO_DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore("projects", { keyPath: "id" }).createIndex("by-updated-at", "updatedAt");
        db.createObjectStore("devices", { keyPath: "id" });
        db.createObjectStore("dashboards", { keyPath: "id" });
        db.createObjectStore("telemetry", { keyPath: "id" })
          .createIndex("by-channel-time", ["deviceId", "channelId", "timestamp"]);
        db.createObjectStore("commands", { keyPath: "commandId" })
          .createIndex("by-device-time", ["deviceId", "issuedAt"]);
        db.createObjectStore("settings", { keyPath: "key" });
      }
    },
    blocking(_currentVersion, _blockedVersion, event) {
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });

  return connection;
}
