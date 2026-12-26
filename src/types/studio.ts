export type BoardId = "esp32-devkit-v1" | "esp32-s3" | "esp32-c3" | "yolobit" | "yolobit-rover";
export type IchiBoardType = "esp32-devkit-v1" | "esp32" | "esp32-s3" | "esp32-c3" | "homebit-v3";
export type Language = "blocks" | "javascript" | "python" | "cpp";
export type TextLanguage = Exclude<Language, "blocks">;
export type ChannelValue = number | boolean | string;
export type JsonValue = null | ChannelValue | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };

export interface Project {
  id: string;
  name: string;
  description: string;
  boardId: BoardId;
  language: Language;
  workspace: JsonObject;
  schemaVersion: number;
  generatedCode: Partial<Record<TextLanguage, string>>;
  editedCode: Partial<Record<TextLanguage, string>>;
  components: JsonObject[];
  deviceId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BoardProfile {
  id: BoardId;
  label: string;
  virtual: boolean;
  hardware?: { transport: string; firmware: string; baudRate: number; image?: string; capabilities: readonly string[] };
  pins: { id: string; capabilities: string[] }[];
  demoMapping: Record<string, string>;
}

type ChannelData =
  | { type: "number"; value: number; unit?: string; min?: number; max?: number; integer?: boolean }
  | { type: "boolean"; value: boolean }
  | { type: "string"; value: string };

export type Channel = ChannelData & {
  id: string;
  name: string;
  access: "read" | "write" | "read-write";
  reported?: boolean;
  configuredValue?: ChannelValue;
  createdAt?: string;
};

export interface Device {
  mqttPaused?: boolean;
  id: string;
  name: string;
  boardId: BoardId;
  status: "online" | "offline";
  lastSeen: string | null;
  firmwareVersion: string;
  channels: Channel[];
  ichiBoardType?: IchiBoardType;
}

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Widget {
  id: string;
  type: "switch" | "button" | "slider" | "gauge" | "value" | "line-chart" | "led" | "terminal" | "text-input";
  deviceId: string;
  channelId: string;
  config: JsonObject;
  layout: WidgetLayout;
}

export interface Dashboard {
  id: string;
  name: string;
  deviceId: string;
  widgets: Widget[];
  layouts: Partial<Record<string, Record<string, WidgetLayout>>>;
}

export interface Command {
  commandId: string;
  deviceId: string;
  channelId: string;
  value: ChannelValue;
  issuedAt: string;
  ttlMs: number;
}

export type Ack = { commandId: string } & (
  | { status: "ack"; reportedValue: ChannelValue }
  | { status: "failed" | "expired"; error: string }
);

export interface Telemetry {
  id: string;
  deviceId: string;
  channelId: string;
  value: ChannelValue;
  timestamp: string;
  receivedAt?: string;
}

