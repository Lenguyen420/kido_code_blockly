import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const packageRoot = dirname(require.resolve("blockly"));
const publicPath = fileURLToPath(new URL("../public/blockly-media", import.meta.url));
await mkdir(publicPath, { recursive: true });
await cp(join(packageRoot, "media"), publicPath, { recursive: true });
