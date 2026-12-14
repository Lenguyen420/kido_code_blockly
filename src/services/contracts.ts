import type { Ack, Command, Dashboard, Device, Project, Telemetry } from "@/types/studio";

export interface Repository<RecordType> {
  list(): Promise<RecordType[]>;
  get(id: string): Promise<RecordType | undefined>;
  save(record: RecordType): Promise<void>;
  remove(id: string): Promise<void>;
}

export type ProjectSummary = Omit<Project, "workspace" | "generatedCode" | "editedCode" | "components">;
export type ProjectRepository = Omit<Repository<Project>, "list"> & {
  list(maximum?: number): Promise<ProjectSummary[]>;
};
export type DeviceRepository = Repository<Device>;
export type DashboardRepository = Repository<Dashboard>;

export type IoTEvent =
  | { type: "telemetry"; telemetry: Telemetry }
  | { type: "status"; deviceId: string; status: Device["status"] }
  | { type: "ack"; ack: Ack };

export interface IoTTransport {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(listener: (event: IoTEvent) => void): () => void;
  sendCommand(command: Command): Promise<void>;
}
