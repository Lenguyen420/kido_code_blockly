import { openDB, type DBSchema } from "idb";

interface OtaKeyStore extends DBSchema {
  keys: { key: string; value: CryptoKey };
}

function openKeys() {
  return openDB<OtaKeyStore>("kido-ble-authorization", 1, {
    upgrade(db) { db.createObjectStore("keys"); },
  });
}

export async function loadOtaKey(deviceId: string) {
  const db = await openKeys();
  try { return await db.get("keys", deviceId); }
  finally { db.close(); }
}

export async function signOtaImage(key: CryptoKey, challenge: Uint8Array, request: Uint8Array, digest: Uint8Array) {
  if (challenge.length !== 16 || request.length !== 5 || digest.length !== 32) {
    throw new Error("Thông tin xác thực Bluetooth OTA không hợp lệ.");
  }
  const message = new Uint8Array(53);
  message.set(challenge);
  message.set(request, 16);
  message.set(digest, 21);
  const mac = await crypto.subtle.sign("HMAC", key, message);
  return new Uint8Array(mac, 0, 16);
}

export async function signOtaBoot(key: CryptoKey, challenge: Uint8Array, image: { state: number; slot: number; hash: Uint8Array }) {
  const message = Uint8Array.of(...challenge, image.state, image.slot, ...image.hash);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, message), 0, 16);
}

export async function createOtaCipher(key: CryptoKey, challenge: Uint8Array) {
  const message = Uint8Array.of(...challenge, ...new TextEncoder().encode("KIDO-OTA-AES-GCM"));
  const secret = new Uint8Array(await crypto.subtle.sign("HMAC", key, message), 0, 16);
  try { return await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt"]); }
  finally { secret.fill(0); }
}

export async function encryptOtaSector(key: CryptoKey, sector: number, data: Uint8Array<ArrayBuffer>) {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(8, sector, true);
  return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
}
