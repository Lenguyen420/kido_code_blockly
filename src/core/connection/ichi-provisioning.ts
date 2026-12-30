import { live, type LiveLink } from "./esp32-live";

const command = { begin: 0x70, chunk: 0x71, commit: 0x72, erase: 0x73, probe: 0x74 };
const chunkSize = 6;
const errors = ["", "Bo từ chối cấu hình. Kiểm tra firmware và thông tin đã nhập.",
  "Bo đang xử lý cấu hình khác. Thử lại sau vài giây.",
  "Bo chưa có NVS mã hóa cho Ichi IoT. Kiểm tra Flash Encryption và bảng phân vùng.",
  "Bo không thể lưu hoặc xóa cấu hình trong NVS.", "Bo chưa có Device Token phù hợp."];
const credentialRequired = 5;
export type IchiStorageMode = "education" | "secure" | "legacy";
export const ichiEducationWarning = "Education Mode · Wi-Fi và Device Token được lưu trong NVS thường, có thể bị đọc khi truy cập vật lý vào Flash. Chỉ dùng thông tin dành cho thử nghiệm.";

export class IchiProvisioningError extends Error {
  constructor(message: string, readonly code?: number) { super(message); }
}

type Configuration = { ssid: string; password: string; deviceId: string; token: string; endpoint: string };

export function ichiWifiIssue(ssid: string, password: string) {
  const encoder = new TextEncoder();
  const network = encoder.encode(ssid);
  const key = encoder.encode(password);
  try {
    if (!network.length || network.length > 32 || network.includes(0)) {
      return { field: "ssid" as const, message: "Nhập tên Wi-Fi hợp lệ, dài từ 1 đến 32 byte." };
    }
    if (key.includes(0) || (key.length && (key.length < 8 || (key.length > 63 && !/^[0-9a-f]{64}$/i.test(password))))) {
      return { field: "password" as const, message: "Nhập mật khẩu của mạng Wi-Fi (8–63 byte hoặc 64 ký tự hex). Để trống nếu Wi-Fi mở." };
    }
  } finally {
    network.fill(0);
    key.fill(0);
  }
}

export function ichiMqttEndpoint(endpoint: string) {
  let url: URL;
  try { url = new URL(endpoint); } catch { return; }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const plaintext = url.protocol === "mqtt:";
  if ((!plaintext && url.protocol !== "mqtts:") || !/^[a-z0-9.:-]{1,253}$/i.test(host) ||
      url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname)) {
    return;
  }
  const port = url.port ? Number(url.port) : plaintext ? 1883 : 8883;
  if (!port) return;
  return { host, port, plaintext, endpoint: url.toString() };
}

export function encodeIchiConfiguration({ ssid, password, deviceId, token, endpoint }: Configuration, reuseToken = false) {
  const fail = (message: string): never => { throw new IchiProvisioningError(message); };
  const brokerAddress = ichiMqttEndpoint(endpoint);
  if (!brokerAddress) return fail("Địa chỉ MQTT không hợp lệ. Nhập giao thức, tên máy chủ và cổng.");
  const { host, port, plaintext } = brokerAddress;
  if (!/^ichi-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(deviceId)) return fail("Device ID không hợp lệ.");
  const wifiIssue = ichiWifiIssue(ssid, password);
  if (wifiIssue) return fail(wifiIssue.message);
  const encoder = new TextEncoder();
  const fields = [ssid, password, deviceId, host, token].map((value) => encoder.encode(value));
  try {
    const [network, key, , broker, credential] = fields;
    if (fields.some((field) => field.includes(0))) return fail("Cấu hình có ký tự không hợp lệ.");
    if ((!credential.length && !reuseToken) || credential.length > 256) return fail("Device Token không hợp lệ.");
    const bytes = new Uint8Array(8 + fields.reduce((length, field) => length + field.length, 0));
    bytes.set([1, Number(plaintext), port & 255, port >> 8, network.length, key.length, broker.length]);
    let offset = 8;
    for (const field of fields) { bytes.set(field, offset); offset += field.length; }
    return bytes;
  } finally {
    for (const field of fields) field.fill(0);
  }
}

async function send(link: LiveLink, opcode: number, offset = 0, bytes?: Uint8Array) {
  link.signal.throwIfAborted();
  const frame = new Uint8Array(Math.max(live.requestSize, 3 + (bytes?.length ?? 0)));
  frame.set([opcode, offset & 255, offset >> 8]);
  if (bytes) frame.set(bytes, 3);
  try {
    const response = await link.exchange(frame, true);
    if (response.length !== live.responseSize) throw new IchiProvisioningError("Phản hồi cấu hình từ bo không hợp lệ.");
    if (response[0]) throw new IchiProvisioningError(errors[response[0]] ?? "Bo từ chối yêu cầu cấu hình.", response[0]);
    return response[1];
  } finally {
    frame.fill(0);
  }
}

export async function provisionIchiDevice(link: LiveLink, config: Configuration, reuseToken = false) {
  const bytes = encodeIchiConfiguration(config, reuseToken);
  try {
    await send(link, command.begin, bytes.length);
    const size = link.provisionChunk ?? chunkSize;
    for (let offset = 0; offset < bytes.length; offset += size) {
      await send(link, command.chunk, offset, bytes.subarray(offset, offset + size));
    }
    await send(link, command.commit);
  } finally {
    bytes.fill(0);
  }
}

export async function probeIchiStorage(link: LiveLink): Promise<IchiStorageMode> {
  const mode = await send(link, command.probe);
  if (mode === 1) return "education";
  if (mode === 2) return "secure";
  return "legacy";
}

export async function provisionIchiFlash(link: LiveLink, config: Omit<Configuration, "token">, obtainToken: () => Promise<string>,
  reuse = true, reportMode?: (mode: IchiStorageMode) => void) {
  if (!reuse || reportMode) {
    const mode = await probeIchiStorage(link);
    reportMode?.(mode);
  }
  if (reuse) {
    try { return await provisionIchiDevice(link, { ...config, token: "" }, true); }
    catch (error) {
      if (!(error instanceof IchiProvisioningError) || error.code !== credentialRequired) throw error;
    }
  }
  link.signal.throwIfAborted();
  const token = await obtainToken();
  await provisionIchiDevice(link, { ...config, token });
}

export const eraseIchiConfiguration = (link: LiveLink) => send(link, command.erase);
