import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { isIPv4 } from "node:net";
import { parseArgs } from "node:util";

const require = createRequire(import.meta.url);
const { values } = parseArgs({ options: { lan: { type: "string" }, key: { type: "string" }, cert: { type: "string" } } });
const args = [require.resolve("next/dist/bin/next"), "dev"];
let origin = "";
if (values.lan) {
  const url = new URL(values.lan);
  const [first, second] = url.hostname.split(".").map(Number);
  const privateAddress = isIPv4(url.hostname) &&
    (first === 10 || first === 172 && second >= 16 && second <= 31 || first === 192 && second === 168);
  if (!privateAddress || url.protocol !== "https:" || url.pathname !== "/" || url.username || url.password || url.search || url.hash ||
      !values.key || !values.cert || !statSync(values.key).isFile() || !statSync(values.cert).isFile()) {
    throw new Error("Dùng --lan với một địa chỉ HTTPS nội bộ và hai tệp --key, --cert.");
  }
  origin = url.origin;
  args.push("--hostname", url.hostname, "--port", url.port || "443", "--experimental-https",
    "--experimental-https-key", values.key, "--experimental-https-cert", values.cert);
} else {
  if (values.key || values.cert) throw new Error("--key và --cert được dùng cùng tùy chọn --lan.");
  args.push("--hostname", "127.0.0.1");
}
const server = spawn(process.execPath, args, {
  env: { ...process.env, KIDO_LOCAL_ESP_IDF: "1", KIDO_LOCAL_COMPILER_ORIGIN: origin },
  stdio: "inherit",
});
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.on("exit", (code) => { process.exitCode = code ?? 1; });
