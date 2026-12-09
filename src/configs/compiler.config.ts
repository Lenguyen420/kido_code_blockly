import pioEnvironments from "./compiler-targets.json";

export const espIdfVersion = "5.5.4";
export const compilerLabels = { "esp-idf": `ESP-IDF ${espIdfVersion}`, platformio: "PlatformIO (PIO Home)" } as const;
export const compilerIds = ["esp-idf", "platformio"] as const;
export const defaultCompiler = "esp-idf";
export const esp32Boards = ["esp32-devkit-v1", "esp32-s3", "esp32-c3"] as const;
export const idfTargets = {
  "esp32-devkit-v1": "esp32", "esp32-s3": "esp32s3", "esp32-c3": "esp32c3",
} as const satisfies Record<(typeof esp32Boards)[number], keyof typeof pioEnvironments>;
export { pioEnvironments };
