import type { IchiDataType } from "@/core/iot/ichi-types";
import type { Program, Statement } from "@/core/ir/program";

const dataTypes: Record<IchiDataType, string> = { boolean: "boolean", integer: "integer", float: "floating", string: "string" };

export function ichiEventFunctions(events: NonNullable<Program["ichiEvents"]>, render: (body: Statement[]) => string[]) {
  const handlers = new Map<string, { condition: string; body: Statement[]; listener?: string }>();
  for (const event of events) {
    const [name, condition] = event.trigger === "connected"
      ? ["khi_ichi_ket_noi", "kido_ichi_iot::take_connected()"]
      : [`khi_ichi_nhan_v${event.pin}_${event.dataType}`, `kido_ichi_iot::take_received(${event.pin}, kido_ichi_iot::DataType::${dataTypes[event.dataType]})`];
    const handler = handlers.get(name);
    if (handler) handler.body.push(...event.body);
    else handlers.set(name, { condition, body: [...event.body], ...(event.trigger === "receive" && {
      listener: `kido_ichi_iot::listen(${event.pin}, kido_ichi_iot::DataType::${dataTypes[event.dataType]});`,
    }) });
  }
  const functions: string[] = [];
  const dispatch: string[] = [];
  const listeners: string[] = [];
  for (const [name, { condition, body, listener }] of handlers) {
    functions.push(`  void ${name}() {`, ...render(body), "  }", "");
    if (listener) {
      listeners.push(`    ${listener}`);
      dispatch.push(`    if (${condition}) {`, `      ${name}();`,
        `      kido_ichi_iot::finish_received(${body.length ? "kido_live::persistent_enabled()" : "false"});`, "    }");
    } else dispatch.push(`    if (${condition}) ${name}();`);
  }
  return { functions, dispatch, listeners };
}
