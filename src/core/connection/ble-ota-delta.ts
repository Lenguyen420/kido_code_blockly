import { compressOtaSector, otaCommand, otaSectorFrames, otaSectorSize } from "./ble-ota-protocol";

const cacheName = "kido-ota-base-v1";
const cacheKey = (hash: Uint8Array) =>
  "/ota/" + Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");

export async function rememberOtaImage(image: Uint8Array<ArrayBuffer>, digest?: Uint8Array) {
  const hash = digest ?? new Uint8Array(await crypto.subtle.digest("SHA-256", image));
  const cache = await caches.open(cacheName);
  await cache.put(cacheKey(hash), new Response(image));
  const keys = await cache.keys();
  for (const key of keys.slice(0, -4)) await cache.delete(key);
}

export async function loadOtaBase(hash: Uint8Array, capacity: number) {
  const cache = await caches.open(cacheName);
  const response = await cache.match(cacheKey(hash));
  if (!response) return;
  const image = new Uint8Array(await response.arrayBuffer());
  if (image.length > capacity) return;
  const actual = new Uint8Array(await crypto.subtle.digest("SHA-256", image));
  if (actual.every((byte, index) => byte === hash[index])) return image;
}

export function copyFrame(sector: number, source: number, count: number) {
  const payload = new Uint8Array(7);
  const view = new DataView(payload.buffer);
  view.setUint16(0, sector, true);
  payload[2] = 0xfe;
  view.setUint16(3, source, true);
  view.setUint16(5, count, true);
  return otaCommand(payload);
}

// Match complete sectors, including sectors relocated by the linker. Compare
// every byte before issuing a copy, even when the short index key matches.
export async function planDelta(base: Uint8Array, image: Uint8Array<ArrayBuffer>, packet: number,
  compressed: boolean, signal: AbortSignal) {
  const index = new Map<number, number[]>();
  const key = (bytes: Uint8Array, offset: number) =>
    new DataView(bytes.buffer, bytes.byteOffset).getUint32(offset, true);
  for (let offset = 0; offset + otaSectorSize <= base.length; offset += otaSectorSize) {
    const prefix = key(base, offset);
    if (!index.has(prefix)) index.set(prefix, []);
    index.get(prefix)!.push(offset / otaSectorSize);
  }
  const copies = new Map<number, { source: number; count: number }>();
  const packed = new Map<number, Uint8Array>();
  let fullCost = 0;
  let deltaCost = 0;
  let run: { source: number; count: number } | undefined;
  for (let offset = 0; offset < image.length; offset += otaSectorSize) {
    signal.throwIfAborted();
    const sector = offset / otaSectorSize;
    const bytes = image.subarray(offset, offset + otaSectorSize);
    const encoded = compressed ? await compressOtaSector(bytes).catch(() => undefined) : undefined;
    if (encoded) packed.set(sector, encoded);
    const frames = otaSectorFrames(sector, bytes, packet, encoded);
    // Model BLE packet overhead and one ACK per copy run in packet units.
    const cost = frames.frames.length + 1;
    fullCost += cost;
    const candidates = bytes.length === otaSectorSize ? index.get(key(image, offset)) : undefined;
    const source = candidates?.find((candidate) =>
      bytes.every((byte, i) => byte === base[candidate * otaSectorSize + i]));
    if (source === undefined) {
      run = undefined;
      deltaCost += cost;
    } else if (run && run.source + run.count === source && run.count < 32) {
      run.count++;
    } else {
      run = { source, count: 1 };
      copies.set(sector, run);
      deltaCost += 2;
    }
  }
  // Allow for base negotiation and local flash reads.
  return { copies: deltaCost + 3 < fullCost * 0.9 ? copies : undefined, packed };
}
