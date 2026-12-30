export const live = {
  begin: 1, heartbeat: 2, stop: 3, reset: 4,
  input: 5, output: 6, write: 7, read: 8, adc: 9, pwm: 10, servo: 11, motor: 12,
  request: 3, response: 4, probe: 5, capabilities: 6, bleMarker: 0xff, requestSize: 9, responseSize: 3,
} as const;

export type LiveLink = {
  signal: AbortSignal;
  provisionChunk?: number;
  exchange(payload: Uint8Array, sensitive?: boolean): Promise<Uint8Array>;
};

const errors = [
  "", "Lệnh Live Runtime không hợp lệ.", "Bo đang được điều khiển bởi một phiên Live Runtime khác.",
  "Phiên Live Runtime đã hết hạn.", "GPIO không hỗ trợ thao tác này trên bo đã chọn.",
  "ESP32 không thực hiện được thao tác phần cứng.",
];

export async function liveCommand(link: LiveLink, token: number, op: number, pin = 0, value = 0, reverse = 0) {
  link.signal.throwIfAborted();
  const payload = new Uint8Array(live.requestSize);
  const data = new DataView(payload.buffer);
  data.setUint8(0, op);
  data.setUint32(1, token, true);
  data.setUint8(5, pin);
  data.setUint8(6, reverse);
  data.setInt16(7, value, true);
  const response = await link.exchange(payload);
  if (response.length !== live.responseSize) throw new Error("Phản hồi Live Runtime sai kích thước.");
  if (response[0]) throw new Error(errors[response[0]] ?? `Lỗi Live Runtime (${response[0]}).`);
  return response[1] | (response[2] << 8);
}
