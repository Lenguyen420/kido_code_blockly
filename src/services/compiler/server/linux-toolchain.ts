import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { espIdfVersion, pioEnvironments } from "@/configs/compiler.config";
import type { CompilerAdapter } from "../compiler.service";
import type { CompilerEnvironment } from "./compiler-environment";
import { readFirmware } from "./firmware.service";

type RunTool = (
  command: string, args: string[], cwd: string, onLine: (line: string) => void,
) => Promise<void>;

function toolRunner(config: CompilerEnvironment): RunTool {
  return (command, args, cwd, onLine) => {
    config.signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
      const env = { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" };
      delete (env as NodeJS.ProcessEnv).MONGODB_URI;
      const child = spawn(command, args, {
        cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"],
      });
      for (const stream of [child.stdout, child.stderr]) {
        createInterface({ input: stream, crlfDelay: Infinity }).on("line", (line) => {
          if (line.trim()) onLine(line.slice(0, 8192));
        });
      }

      let failed: Error | undefined;
      let forceKill: ReturnType<typeof setTimeout> | undefined;
      const killGroup = (signal: NodeJS.Signals) => {
        if (!child.pid) return;
        try { process.kill(-child.pid, signal); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") child.kill(signal);
        }
      };
      const stop = (message: string) => {
        if (failed) return;
        failed = new Error(message);
        killGroup("SIGTERM");
        forceKill = setTimeout(() => killGroup("SIGKILL"), 3000);
        forceKill.unref();
      };
      const abort = () => stop("Máy chủ đang dừng trình biên dịch.");
      config.signal?.addEventListener("abort", abort, { once: true });
      const deadline = setTimeout(() => stop("Trình biên dịch vượt thời gian cho phép."), config.timeoutMs ?? 600_000);
      deadline.unref();

      child.once("error", (error) => { failed ??= error; });
      child.once("close", (code) => {
        if (forceKill) killGroup("SIGKILL");
        clearTimeout(forceKill);
        clearTimeout(deadline);
        config.signal?.removeEventListener("abort", abort);
        if (failed) reject(failed);
        else if (code === 0) resolve();
        else reject(new Error(`Trình biên dịch kết thúc với mã ${code ?? "không xác định"}. Xem nhật ký build.`));
      });
    });
  };
}

async function writeChanged(file: string, value: string) {
  const current = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (current !== value) await writeFile(file, value);
}

export function linuxAdapters(config: CompilerEnvironment, run = toolRunner(config)) {
  const idf: CompilerAdapter = async (source, target, onLine) => {
    const project = config.espIdfProject;
    const build = join(project, "build", "studio-" + target);
    const generated = join(build, "kido_program.cpp");
    const versionFile = await readFile(join(config.idfFramework, "tools", "cmake", "version.cmake"), "utf8");
    const installed = ["MAJOR", "MINOR", "PATCH"].map((part) =>
      new RegExp(`set\\(IDF_VERSION_${part}\\s+(\\d+)\\)`).exec(versionFile)?.[1],
    ).join(".");
    if (installed !== espIdfVersion) throw new Error(`Máy chủ cần ESP-IDF ${espIdfVersion}.`);
    await mkdir(build, { recursive: true });
    await writeChanged(generated, source);
    await run(join(config.idfFramework, "tools", "idf.py"), [
      "-B", build, "-D", `IDF_TARGET=${target}`, "-D", `SDKCONFIG=${join(build, "sdkconfig")}`,
      "-D", `KIDO_PROGRAM_SOURCE=${generated}`, "build",
    ], project, onLine);
    return readFirmware(build, "flasher_args.json", target);
  };

  const platformio: CompilerAdapter = async (source, target, onLine) => {
    const project = config.platformIoProject;
    const environment = pioEnvironments[target];
    const component = join(project, "src", "CMakeLists.txt");
    const cmake = await readFile(component, "utf8");
    const missing = ["esp_driver_ledc", "esp_driver_rmt", "esp_driver_i2c"]
      .map((id) => 'target_link_libraries(${COMPONENT_LIB} PRIVATE idf::' + id + ')')
      .filter((dependency) => !cmake.includes(dependency));
    if (source.includes("kido_ichi_iot.hpp")) {
      const manifest = join(project, "src", "idf_component.yml");
      await writeFile(manifest, "dependencies:\n  espressif/mqtt: '^1.0.0'\n  espressif/cjson: '^1.7.19'\n", { flag: "wx" })
        .catch((error: NodeJS.ErrnoException) => { if (error.code !== "EEXIST") throw error; });
      if (!cmake.includes("kido_ichi_iot.cpp")) {
        missing.push(
          "if(CONFIG_MQTT_PROTOCOL_5)",
          '    target_sources(${COMPONENT_LIB} PRIVATE "${KIDO_FIRMWARE}/kido_ichi_iot.cpp")',
          "    target_link_libraries(${COMPONENT_LIB} PRIVATE idf::esp_wifi idf::esp_event idf::esp_netif)",
          "endif()",
        );
      }
      const sdk = join(project, `sdkconfig.${environment}`);
      const current = await readFile(sdk, "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return "";
      });
      if (current && !/^CONFIG_MQTT_PROTOCOL_5=y$/m.test(current)) {
        const updated = current.replace(/^(?:# CONFIG_MQTT_PROTOCOL_5 is not set|CONFIG_MQTT_PROTOCOL_5=.*)\r?\n/m, "");
        await writeChanged(sdk, updated.trimEnd() + "\nCONFIG_MQTT_PROTOCOL_5=y\n");
      }
    }
    if (missing.length) await writeChanged(component, [cmake.trimEnd(), ...missing, ""].join("\n"));
    await writeChanged(join(project, "kido-ota.csv"), await readFile(join(config.espIdfProject, "kido-ota.csv"), "utf8"));
    const override = join(project, ".pio", "kido-ota.ini");
    await mkdir(join(project, ".pio"), { recursive: true });
    await writeChanged(override, [
      "[platformio]", `extra_configs = ${resolve(project, config.platformIoConfig || "platformio.ini")}`,
      ...Object.values(pioEnvironments).flatMap((env) => ["", `[env:${env}]`, "board_build.partitions = kido-ota.csv"]), "",
    ].join("\n"));
    await writeChanged(join(project, "src", `kido_program.${target}.cpp`), source);
    await run(config.platformIoExecutable ?? "pio", [
      "run", "--project-dir", project, "--project-conf", override, "--environment", environment,
    ], project, onLine);
    return readFirmware(join(project, ".pio", "build", environment), "kido-flash.json", target);
  };

  return { "esp-idf": idf, platformio };
}
