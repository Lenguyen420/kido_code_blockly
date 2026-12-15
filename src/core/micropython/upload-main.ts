import type { MicroPythonRepl } from "./repl";

type UploadOptions = {
  signal?: AbortSignal;
  beforeCommand?: () => Promise<void>;
};

type FileRepl = Pick<MicroPythonRepl, "execute">;

export async function uploadVerifiedMainProgram(repl: FileRepl, source: Uint8Array, options: UploadOptions & {
  reopen: () => Promise<void>;
}) {
  const temporaryFile = "_kido_main.tmp";
  const transfer = crypto.randomUUID().slice(0, 8);

  async function confirmed(command: string, expected: string, step: string) {
    let reopen = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      options.signal?.throwIfAborted();
      await options.beforeCommand?.();
      if (reopen) await options.reopen();

      let result;
      try {
        result = await repl.execute(command, 8_000, options.signal);
      } catch (error) {
        options.signal?.throwIfAborted();
        if (!(error instanceof DOMException) || error.name !== "TimeoutError") throw error;
        reopen = true;
        continue;
      }
      if (result.stderr.trim()) throw new Error(result.stderr.trim());
      if (result.stdout.split(/[\r\n]+/).some((line) => line.trim() === expected)) return;
      reopen = false;
    }
    throw new Error(`Yolo:Bit chưa xác nhận ${step} sau 3 lần gửi. Hãy thử nạp lại qua Bluetooth hoặc USB.`);
  }

  const start = `KIDO_FILE_${transfer}_START`;
  await confirmed([
    "import os",
    "from ubinascii import a2b_base64, b2a_base64",
    `open("${temporaryFile}", "wb").close()`,
    "def _kido_write_chunk(offset, size, encoded, ack):",
    `    with open("${temporaryFile}", "r+b") as file:`,
    "        file.seek(offset)",
    "        file.write(a2b_base64(encoded))",
    `    with open("${temporaryFile}", "rb") as file:`,
    "        file.seek(offset)",
    "        print(ack, offset, b2a_base64(file.read(size)).decode().strip())",
    `print("${start}")`,
  ].join("\n"), start, "tạo tệp tạm");

  const chunkSize = 64;
  for (let offset = 0; offset < source.length; offset += chunkSize) {
    const chunk = source.subarray(offset, offset + chunkSize);
    const encoded = btoa(String.fromCharCode(...chunk));
    const ack = `KIDO_FILE_${transfer}_${offset}`;
    // An absolute offset allows retrying even if the write succeeded and only its acknowledgement was lost.
    await confirmed(`_kido_write_chunk(${offset}, ${chunk.length}, "${encoded}", "${ack}")`,
      `${ack} ${offset} ${encoded}`, `dữ liệu tại byte ${offset + 1}/${source.length}`);
  }

  const saved = `KIDO_FILE_${transfer}_SAVED`;
  // A retry after a lost acknowledgement may find the already committed file.
  await confirmed([
    `if "${temporaryFile}" in os.listdir():`,
    `    assert os.stat("${temporaryFile}")[6] == ${source.length}, "KIDO: incomplete file"`,
    `    os.rename("${temporaryFile}", "main.py")`,
    `assert os.stat("main.py")[6] == ${source.length}, "KIDO: incomplete file"`,
    `print("${saved}")`,
  ].join("\n"), saved, "lưu main.py");
}

export function uploadMainProgram(repl: FileRepl, source: Uint8Array, options?: UploadOptions) {
  return uploadPythonFile(repl, "main.py", source, options);
}

export async function uploadPythonFile(repl: FileRepl, file: string, source: Uint8Array, options: UploadOptions = {}) {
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
