import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { flashCompareChunkSize, type Esp32Target, type FirmwareImage } from "@/types/compiler.types";

const manifestSchema = z.object({
  extra_esptool_args: z.object({ chip: z.string() }),
  flash_files: z.record(z.string().regex(/^0x[0-9a-f]{1,8}$/i), z.string().regex(/^(?:[\w-]+\/)*[\w-]+\.bin$/)),
});

export async function readFirmware(directory: string, manifestName: string, target: Esp32Target): Promise<FirmwareImage[]> {
  const manifest = manifestSchema.parse(JSON.parse(await readFile(join(directory, manifestName), "utf8")));
  if (manifest.extra_esptool_args.chip !== target || Object.keys(manifest.flash_files).length < 3) {
    throw new Error("Firmware build không khớp cấu hình bo ESP32.");
  }
  const segments = await Promise.all(Object.entries(manifest.flash_files).map(async ([offset, filename]) => {
    const binary = await readFile(join(directory, filename));
    if (!binary.length) throw new Error(`Tệp firmware ${filename} rỗng.`);
    return { address: Number(offset), filename, binary };
  }));
  const boot = segments.find(({ filename }) => /(?:^|\/)bootloader\.bin$/i.test(filename));
  const table = segments.find(({ filename }) => /(?:^|\/)(?:partitions|partition-table)\.bin$/i.test(filename));
  const sorted = segments.toSorted((a, b) => a.address - b.address);
  if (!boot || !table || boot.address !== (target === "esp32" ? 0x1000 : 0) || sorted.some(({ address }, i) =>
    address % 4096 !== 0 || (i > 0 && sorted[i - 1].address + sorted[i - 1].binary.length > address))) {
    throw new Error("Địa chỉ bootloader hoặc vùng flash trong manifest không hợp lệ.");
  }
  const appAddresses = new Set<number>();
  const otaSlots = new Map<number, number>();
  let otaData: { address: number; capacity: number } | undefined;
  for (let offset = 0; offset + 32 <= table.binary.length && table.binary.readUInt16LE(offset) === 0x50aa; offset += 32) {
    const type = table.binary[offset + 2];
    const subtype = table.binary[offset + 3];
    const address = table.binary.readUInt32LE(offset + 4);
    const capacity = table.binary.readUInt32LE(offset + 8);
    if (type === 1 && subtype === 0 && capacity === 0x2000) otaData = { address, capacity };
    if (type !== 0) continue;
    if (subtype === 0x10 || subtype === 0x11) otaSlots.set(address, capacity);
    if (segments.some((segment) => segment !== boot && segment !== table &&
      segment.address === address && segment.binary.length <= capacity && segment.binary[0] === 0xe9)) appAddresses.add(address);
  }
  if (!appAddresses.size) throw new Error("Địa chỉ application không khớp bảng phân vùng của firmware.");
  const otaLayout = otaSlots.size === 2 && otaData;
  // PlatformIO's USB manifest can omit the erased OTA selection sectors.
  // Include them so USB recovery always boots the image just written to ota_0.
  if (otaLayout && !segments.some(({ address }) => address === otaLayout.address)) {
    segments.push({ address: otaLayout.address, filename: "ota_data_initial.bin",
      binary: Buffer.alloc(otaLayout.capacity, 0xff) });
  }
  return segments.sort((a, b) => a.address - b.address).map(({ address, binary }) => {
    const padding = Buffer.alloc((4 - binary.length % 4) % 4, 0xff);
    const chunkMd5 = appAddresses.has(address) && binary.length > flashCompareChunkSize
      ? Array.from({ length: Math.ceil(binary.length / flashCompareChunkSize) }, (_, index) => {
        const start = index * flashCompareChunkSize;
        const end = start + flashCompareChunkSize;
        const hash = createHash("md5").update(binary.subarray(start, end));
        if (end >= binary.length) hash.update(padding);
        return hash.digest("hex");
      })
      : undefined;
    return {
      address,
      data: binary.toString("base64"),
      md5: createHash("md5").update(binary).update(padding).digest("hex"),
      chunkMd5,
      ...(otaLayout && otaSlots.has(address) && appAddresses.has(address)
        ? { otaApplication: true as const, otaSlotSize: Math.min(...otaSlots.values()) }
        : {}),
    };
  });
}
