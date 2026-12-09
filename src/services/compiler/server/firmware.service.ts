import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Esp32Target, FirmwareImage } from "@/types/compiler.types";

const manifestSchema = z.object({
  extra_esptool_args: z.object({ chip: z.string() }),
  flash_files: z.record(z.string().regex(/^0x[0-9a-f]{1,8}$/i), z.string().regex(/^(?:[\w-]+\/)*[\w-]+\.bin$/)),
});

export async function readFirmware(directory: string, manifestName: string, target: Esp32Target): Promise<FirmwareImage[]> {
  const manifest = manifestSchema.parse(JSON.parse(await readFile(join(directory, manifestName), "utf8")));
  if (manifest.extra_esptool_args.chip !== target || Object.keys(manifest.flash_files).length < 3) {
    throw new Error("Firmware build không khớp cấu hình bo ESP32.");
  }
  return Promise.all(Object.entries(manifest.flash_files).map(async ([offset, filename]) => {
    const binary = await readFile(join(directory, filename));
    if (!binary.length) throw new Error(`Tệp firmware ${filename} rỗng.`);
    const padding = Buffer.alloc((4 - binary.length % 4) % 4, 0xff);
    return {
      address: Number(offset),
      data: binary.toString("base64"),
      md5: createHash("md5").update(binary).update(padding).digest("hex"),
    };
  }));
}
