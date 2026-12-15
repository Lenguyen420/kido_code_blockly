import type { MicroPythonRepl } from "./repl";

type UploadOptions = {
  signal?: AbortSignal;
  beforeCommand?: () => Promise<void>;
};

export function uploadMainProgram(repl: Pick<MicroPythonRepl, "execute">, source: Uint8Array, options?: UploadOptions) {
  return uploadPythonFile(repl, "main.py", source, options);
}

export async function uploadPythonFile(repl: Pick<MicroPythonRepl, "execute">, file: string, source: Uint8Array, options: UploadOptions = {}) {
  if (!/^[a-z][a-z0-9_]*\.py$/.test(file)) throw new Error("Tên tệp Python không hợp lệ.");
  const temporaryFile = `_kido_${file.slice(0, -3)}.tmp`;
  const execute = async (command: string) => {
    await options.beforeCommand?.();
    options.signal?.throwIfAborted();
    const { stderr } = await repl.execute(command, 5_000, options.signal);
    if (stderr.trim()) throw new Error(stderr.trim());
  };

  // Stage the entire file so an interrupted transfer leaves the previous main.py bootable.
  await execute(`import os\nfrom ubinascii import a2b_base64 as _kido_decode\n_kido_file = open("${temporaryFile}", "wb")\n_kido_file.close()`);
  const chunkSize = 192;
  for (let offset = 0; offset < source.length; offset += chunkSize) {
    const chunk = source.subarray(offset, offset + chunkSize);
    const encoded = btoa(String.fromCharCode(...chunk));
    await execute(`with open("${temporaryFile}", "ab") as _kido_file:\n    _kido_file.write(_kido_decode("${encoded}"))`);
  }
  await execute(`assert os.stat("${temporaryFile}")[6] == ${source.length}, "KIDO: incomplete file"\nos.rename("${temporaryFile}", "${file}")`);
}
