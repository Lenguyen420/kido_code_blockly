import { spawn } from "node:child_process";
import { basename, join } from "node:path";
import type { CompilerEnvironment } from "./compiler-environment";

export function runPowerShell(config: CompilerEnvironment, script: string, args: string[], onLine: (line: string) => void, environment?: NodeJS.ProcessEnv) {
  config.signal?.throwIfAborted();
  const env: NodeJS.ProcessEnv = { ...process.env, ...environment, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" };
  for (const name of Object.keys(env)) {
    if (name.toUpperCase() === "MONGODB_URI" || (
      basename(config.powerShell).toLowerCase() === "powershell.exe" && name.toUpperCase() === "PSMODULEPATH"
    )) delete env[name];
  }
  if (basename(config.powerShell).toLowerCase() === "powershell.exe") {
    env.PSModulePath = join(process.env.SystemRoot || "C:/Windows", "System32", "WindowsPowerShell", "v1.0", "Modules");
  }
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
    let failure: Error | undefined;
    let terminated = false;
    function stop(reason: Error) {
      if (terminated || !child.pid) return;
      terminated = true;
      failure = reason;
      if (process.platform === "win32") {
        const taskkill = join(process.env.SystemRoot || "C:/Windows", "System32", "taskkill.exe");
        const killer = spawn(taskkill, ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        killer.once("error", () => { child.kill(); });
        killer.once("exit", (code) => { if (code !== 0) child.kill(); });
      } else {
        child.kill();
      }
    }
    const abort = () => stop(new Error("Backend đang dừng phiên biên dịch."));
    config.signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => {
      stop(new Error("Quá thời gian biên dịch. Hãy thử lại hoặc kiểm tra toolchain trên backend."));
    }, config.timeoutMs ?? 600_000);
    timer.unref();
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
    child.on("error", (error) => { failure ??= error; });
    child.on("close", (code) => {
      clearTimeout(timer);
      config.signal?.removeEventListener("abort", abort);
      for (const send of flush) send();
      if (failure) reject(failure);
      else if (code === 0) resolve();
      else reject(new Error(`Tiến trình biên dịch kết thúc với mã ${code ?? "không xác định"}. Xem chi tiết trong nhật ký.`));
    });
  });
}
