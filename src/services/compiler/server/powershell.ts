import { spawn } from "node:child_process";
import type { CompilerEnvironment } from "./compiler-environment";

export function runPowerShell(config: CompilerEnvironment, script: string, args: string[], onLine: (line: string) => void, environment?: NodeJS.ProcessEnv) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...environment, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" };
  if (environment?.PATH && process.platform === "win32") {
    for (const name of Object.keys(env)) if (name !== "PATH" && name.toLowerCase() === "path") delete env[name];
  }
  return new Promise<void>((resolve, reject) => {
    const child = spawn(config.powerShell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", script, ...args], {
      cwd: config.projectRoot,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });
    const flush = [child.stdout, child.stderr].map((stream) => {
      let pending = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk: string) => {
        const lines = (pending + chunk).split(/[\r\n]+/);
        pending = (lines.pop() ?? "").slice(-65_536);
        for (const line of lines) if (line.trim()) onLine(line.slice(-65_536));
      });
      return () => { if (pending.trim()) onLine(pending); };
    });
    child.on("error", reject);
    child.on("close", (code) => {
      for (const send of flush) send();
      if (code === 0) resolve();
      else reject(new Error(`Tiến trình biên dịch kết thúc với mã ${code ?? "không xác định"}. Xem chi tiết trong nhật ký.`));
    });
  });
}
