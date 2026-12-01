export type SerialStatus = "disconnected" | "connecting" | "connected" | "closing";

export interface ConnectionEvents {
  status(status: SerialStatus, error?: string): void;
  traffic(direction: "TX" | "RX", text: string): void;
}
