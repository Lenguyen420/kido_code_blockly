import { z } from "zod";
import { peripheralCommands, peripheralReads } from "./peripherals";
import { ichiDataTypes, type IchiDataType } from "@/core/iot/ichi-types";

const metadata = { blockId: z.string().max(100).optional() };
const pin = z.number().int().min(0).max(48);
const variable = z.string().regex(/^v[1-5]$/);
const ichiActions = ["wifi", "connect", "update", "disconnect"] as const;
const ichiPinFields = { pin: z.int().min(0).max(255), dataType: z.enum(ichiDataTypes) };
export type IchiPin = { pin: number; dataType: IchiDataType };
export const roverDirections = ["forward", "backward", "turn_left", "turn_right"] as const;
const roverWheelSpeed = z.number().int().min(-100).max(100);
const roverBit = z.number().int().min(0).max(1);
export interface KitBlock { type: string; fields: Record<string, string>; values: Record<string, Expr> }
const kitFields = { type: z.string().regex(/^kido_\w+$/), fields: z.record(z.string().regex(/^\w+$/), z.string().max(32)) };
export type Expr = ({ blockId?: string } & (
  | { kind: "number"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "text"; value: string }
  | { kind: "bleMessage" }
  | { kind: "bleConnected" }
  | { kind: "ichiConnected" }
  | ({ kind: "ichiRead" } & IchiPin)
  | { kind: "bleEventValue"; part: "number" | "text" | "name" }
  | { kind: "yoloButton"; button: "a" | "b" }
  | { kind: "clock"; elapsed: "program" | "timer" }
  | { kind: "peripheralRead"; op: keyof typeof peripheralReads; args: Expr[] }
  | { kind: "variable"; name: string }
  | { kind: "light" }
  | { kind: "roverDistance" }
  | { kind: "roverLine"; index: number }
  | { kind: "roverLineValue"; index: number }
  | { kind: "roverIrReceived"; code: number }
  | { kind: "roverLinePattern"; pattern: [number, number, number, number] }
  | ({ kind: "kitExpression"; output: "number" | "boolean" } & KitBlock)
  | { kind: "read"; pin: number }
  | { kind: "adc"; pin: number }
  | { kind: "abs" | "not"; operand: Expr }
  | { kind: "round"; mode: "nearest" | "up" | "down"; operand: Expr }
  | { kind: "textLength" | "textEmpty"; operand: Expr }
  | { kind: "textJoin"; left: Expr; right: Expr }
  | { kind: "minmax"; op: "MIN" | "MAX"; left: Expr; right: Expr }
  | { kind: "logic"; op: "AND" | "OR"; left: Expr; right: Expr }
  | { kind: "math" | "compare"; op: string; left: Expr; right: Expr }
));
export type Statement = ({ blockId?: string } & (
  | { kind: "mode"; pin: number; mode: "INPUT" | "OUTPUT" }
  | { kind: "write"; pin: number; value: Expr }
  | { kind: "pwm" | "servo"; pin: number; value: Expr }
  | { kind: "motor"; pin: number; reversePin: number; value: Expr }
  | { kind: "roverMove"; direction: (typeof roverDirections)[number]; speed: number; ms?: number }
  | { kind: "roverStop" }
  | { kind: "roverServo"; port: number; angle: number }
  | { kind: "roverServo360"; port: number; speed: number }
  | { kind: "roverSpeedRatio"; left: number; right: number; save: boolean }
  | { kind: "roverIrClear" }
  | { kind: "roverRgb"; index: number; color: string }
  | { kind: "roverWheels"; left: number; right: number }
  | { kind: "roverWhiteLed"; index: number; state: number }
  | ({ kind: "kitStatement" } & KitBlock)
  | { kind: "wifi" }
  | { kind: "ichiIoT"; action: (typeof ichiActions)[number] }
  | ({ kind: "ichiSend"; value: Expr } & IchiPin)
  | { kind: "yoloTone"; frequency: number; ms: number }
  | { kind: "yoloImage"; image: "HAPPY" | "SAD" | "HEART" }
  | { kind: "yoloClear" }
  | { kind: "bleStart" }
  | { kind: "bleConnect"; name?: Expr }
  | { kind: "bleDisconnect" }
  | { kind: "bleTypedSend"; value: Expr; name?: Expr }
  | { kind: "bleSend"; value: Expr }
  | { kind: "bleReceive"; body: Statement[] }
  | { kind: "publish"; channel: string; value: Expr }
  | { kind: "delay" | "log"; value: Expr }
  | { kind: "set"; name: string; value: Expr }
  | { kind: "repeat"; value: Expr; body: Statement[] }
  | { kind: "while"; test: Expr; body: Statement[] }
  | { kind: "count"; name: string; from: Expr; to: Expr; step: Expr; body: Statement[] }
  | { kind: "each"; name: string; items: Expr[]; body: Statement[] }
  | { kind: "flow"; action: "break" | "continue" }
  | { kind: "timerReset" }
  | { kind: "peripheralCommand"; op: keyof typeof peripheralCommands; args: Expr[] }
  | { kind: "if"; test: Expr; then: Statement[]; otherwise: Statement[] }
));
export interface Program {
  version: 1;
  startup: Statement[];
  forever: Statement[];
  events?: { variable: string; body: Statement[]; blockId?: string; kit?: Omit<KitBlock, "values"> }[];
  deviceEvents?: { trigger: DeviceTrigger; body: Statement[]; blockId?: string }[];
  ichiEvents?: ({ body: Statement[]; blockId?: string } & ({ trigger: "connected" } | ({ trigger: "receive" } & IchiPin)))[];
  esp32Peripherals?: {
    buttons?: { a: number; b: number }; buzzer?: number; matrix?: { pin: number; serpentine: boolean };
    homebitI2c?: { sda: number; scl: number; lcdAddress: 0x21 | 0x27 | 0x3f };
  };
}
export const deviceTriggers = ["buttonA", "buttonB", "number", "string", "name_value", "connected", "disconnected"] as const;
export type DeviceTrigger = (typeof deviceTriggers)[number];
export const mathOps = { ADD: "+", SUB: "-", MUL: "*", DIV: "/", POWER: "**", MOD: "%" } as const;
export const compareOps = { LT: "<", LE: "<=", EQ: "==", GE: ">=", GT: ">", NE: "!=" } as const;

const expr: z.ZodType<Expr> = z.lazy(() => z.discriminatedUnion("kind", [
  z.object({ ...metadata, kind: z.literal("number"), value: z.number().min(-1e9).max(1e9) }),
  z.object({ ...metadata, kind: z.literal("boolean"), value: z.boolean() }),
  z.object({ ...metadata, kind: z.literal("text"), value: z.string().max(1000) }),
  z.object({ ...metadata, kind: z.literal("bleMessage") }),
  z.object({ ...metadata, kind: z.literal("bleConnected") }),
  z.object({ ...metadata, kind: z.literal("ichiConnected") }),
  z.strictObject({ ...metadata, ...ichiPinFields, kind: z.literal("ichiRead") }),
  z.object({ ...metadata, kind: z.literal("bleEventValue"), part: z.enum(["number", "text", "name"]) }),
  z.object({ ...metadata, kind: z.literal("yoloButton"), button: z.enum(["a", "b"]) }),
  z.object({ ...metadata, kind: z.literal("clock"), elapsed: z.enum(["program", "timer"]) }),
  z.object({ ...metadata, kind: z.literal("peripheralRead"), op: z.enum(Object.keys(peripheralReads) as (keyof typeof peripheralReads)[]), args: z.array(expr).max(3) }),
  z.object({ ...metadata, kind: z.literal("variable"), name: variable }),
  z.object({ ...metadata, kind: z.literal("light") }),
  z.object({ ...metadata, kind: z.literal("roverDistance") }),
  z.object({ ...metadata, kind: z.literal("roverLine"), index: z.number().int().min(1).max(4) }),
  z.object({ ...metadata, kind: z.literal("roverLineValue"), index: z.number().int().min(1).max(4) }),
  z.object({ ...metadata, kind: z.literal("roverIrReceived"), code: z.number().int().min(0).max(255) }),
  z.object({ ...metadata, kind: z.literal("roverLinePattern"), pattern: z.tuple([roverBit, roverBit, roverBit, roverBit]) }),
  z.object({ ...metadata, ...kitFields, kind: z.literal("kitExpression"), output: z.enum(["number", "boolean"]), values: z.record(z.string(), expr) }),
  z.object({ ...metadata, kind: z.literal("read"), pin }),
  z.object({ ...metadata, kind: z.literal("adc"), pin }),
  z.object({ ...metadata, kind: z.literal("abs"), operand: expr }),
  z.object({ ...metadata, kind: z.literal("round"), mode: z.enum(["nearest", "up", "down"]), operand: expr }),
  z.object({ ...metadata, kind: z.literal("textLength"), operand: expr }),
  z.object({ ...metadata, kind: z.literal("textEmpty"), operand: expr }),
  z.object({ ...metadata, kind: z.literal("textJoin"), left: expr, right: expr }),
  z.object({ ...metadata, kind: z.literal("not"), operand: expr }),
  z.object({ ...metadata, kind: z.literal("minmax"), op: z.enum(["MIN", "MAX"]), left: expr, right: expr }),
  z.object({ ...metadata, kind: z.literal("logic"), op: z.enum(["AND", "OR"]), left: expr, right: expr }),
  z.object({ ...metadata, kind: z.literal("math"), op: z.enum(mathOpsToKeys()), left: expr, right: expr }),
  z.object({ ...metadata, kind: z.literal("compare"), op: z.enum(compareOpsToKeys()), left: expr, right: expr }),
]));
function mathOpsToKeys() { return Object.keys(mathOps) as (keyof typeof mathOps)[]; }
function compareOpsToKeys() { return Object.keys(compareOps) as (keyof typeof compareOps)[]; }

const statement: z.ZodType<Statement> = z.lazy(() => z.discriminatedUnion("kind", [
  z.strictObject({ ...metadata, kind: z.literal("ichiIoT"), action: z.enum(ichiActions) }),
  z.strictObject({ ...metadata, ...ichiPinFields, kind: z.literal("ichiSend"), value: expr }),
  z.object({ ...metadata, kind: z.literal("mode"), pin, mode: z.enum(["INPUT", "OUTPUT"]) }),
  z.object({ ...metadata, kind: z.literal("write"), pin, value: expr }),
  z.object({ ...metadata, kind: z.literal("pwm"), pin, value: expr }),
  z.object({ ...metadata, kind: z.literal("servo"), pin, value: expr }),
  z.object({ ...metadata, kind: z.literal("motor"), pin, reversePin: pin, value: expr }).refine((node) => node.pin !== node.reversePin),
  z.object({ ...metadata, kind: z.literal("roverMove"), direction: z.enum(roverDirections), speed: z.number().int().min(0).max(100), ms: z.number().int().min(1).max(60_000).optional() }),
  z.object({ ...metadata, kind: z.literal("roverStop") }),
  z.object({ ...metadata, kind: z.literal("roverServo"), port: z.number().int().min(1).max(2), angle: z.number().int().min(0).max(180) }),
  z.object({ ...metadata, kind: z.literal("roverServo360"), port: z.number().int().min(1).max(2), speed: roverWheelSpeed }),
  z.object({ ...metadata, kind: z.literal("roverSpeedRatio"), left: z.number().min(0).max(100), right: z.number().min(0).max(100), save: z.boolean() }),
  z.object({ ...metadata, kind: z.literal("roverIrClear") }),
  z.object({ ...metadata, kind: z.literal("roverRgb"), index: z.number().int().min(0).max(6), color: z.string().regex(/^#[0-9a-f]{6}$/i) }),
  z.object({ ...metadata, kind: z.literal("roverWheels"), left: roverWheelSpeed, right: roverWheelSpeed }),
  z.object({ ...metadata, kind: z.literal("roverWhiteLed"), index: z.number().int().min(0).max(2), state: roverBit }),
  z.object({ ...metadata, ...kitFields, kind: z.literal("kitStatement"), values: z.record(z.string(), expr) }),
  z.object({ ...metadata, kind: z.literal("wifi") }),
  z.object({ ...metadata, kind: z.literal("yoloTone"), frequency: z.number().int().min(100).max(5000), ms: z.number().int().min(1).max(1000) }),
  z.object({ ...metadata, kind: z.literal("yoloImage"), image: z.enum(["HAPPY", "SAD", "HEART"]) }),
  z.object({ ...metadata, kind: z.literal("yoloClear") }),
  z.object({ ...metadata, kind: z.literal("bleStart") }),
  z.object({ ...metadata, kind: z.literal("bleConnect"), name: expr.optional() }),
  z.object({ ...metadata, kind: z.literal("bleDisconnect") }),
  z.object({ ...metadata, kind: z.literal("bleTypedSend"), value: expr, name: expr.optional() }),
  z.object({ ...metadata, kind: z.literal("bleSend"), value: expr }),
  z.object({ ...metadata, kind: z.literal("bleReceive"), body: z.array(statement) }),
  z.object({ ...metadata, kind: z.literal("publish"), channel: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/), value: expr }),
  z.object({ ...metadata, kind: z.literal("delay"), value: expr }),
  z.object({ ...metadata, kind: z.literal("log"), value: expr }),
  z.object({ ...metadata, kind: z.literal("set"), name: variable, value: expr }),
  z.object({ ...metadata, kind: z.literal("repeat"), value: expr, body: z.array(statement) }),
  z.object({ ...metadata, kind: z.literal("while"), test: expr, body: z.array(statement) }),
  z.object({ ...metadata, kind: z.literal("count"), name: variable, from: expr, to: expr, step: expr, body: z.array(statement) }),
  z.object({ ...metadata, kind: z.literal("each"), name: variable, items: z.array(expr).max(64), body: z.array(statement) }),
  z.object({ ...metadata, kind: z.literal("flow"), action: z.enum(["break", "continue"]) }),
  z.object({ ...metadata, kind: z.literal("timerReset") }),
  z.object({ ...metadata, kind: z.literal("peripheralCommand"), op: z.enum(Object.keys(peripheralCommands) as (keyof typeof peripheralCommands)[]), args: z.array(expr).max(3) }),
  z.object({ ...metadata, kind: z.literal("if"), test: expr, then: z.array(statement), otherwise: z.array(statement) }),
]));
const schema = z.object({
  version: z.literal(1), startup: z.array(statement), forever: z.array(statement),
  events: z.array(z.object({ ...metadata, variable, body: z.array(statement), kit: z.object(kitFields).optional() })).max(8).optional(),
  deviceEvents: z.array(z.object({ ...metadata, trigger: z.enum(deviceTriggers), body: z.array(statement) })).max(16).optional(),
  ichiEvents: z.array(z.discriminatedUnion("trigger", [
    z.strictObject({ ...metadata, trigger: z.literal("connected"), body: z.array(statement) }),
    z.strictObject({ ...metadata, ...ichiPinFields, trigger: z.literal("receive"), body: z.array(statement) }),
  ])).max(256).optional(),
  esp32Peripherals: z.object({
    buttons: z.object({ a: pin, b: pin }).optional(), buzzer: pin.optional(), matrix: z.object({ pin, serpentine: z.boolean() }).optional(),
    homebitI2c: z.object({ sda: pin, scl: pin, lcdAddress: z.literal([0x21, 0x27, 0x3f]) }).optional(),
  }).refine(({ buttons, buzzer, matrix, homebitI2c }) => {
    const assigned = [buttons?.a, buttons?.b, buzzer, matrix?.pin, homebitI2c?.sda, homebitI2c?.scl].filter((pin) => pin !== undefined);
    return new Set(assigned).size === assigned.length;
  }).optional(),
}).strict();

export class ProgramError extends Error {
  constructor(message: string, readonly blockId?: string) {
    super(message);
    this.name = "ProgramError";
  }
}

type ValueType = "number" | "boolean" | "text";
const ichiValueType: Record<IchiDataType, ValueType> = { boolean: "boolean", integer: "number", float: "number", string: "text" };
function checkArguments(node: { args: Expr[]; blockId?: string }, types: readonly ValueType[]) {
  if (node.args.length !== types.length || node.args.some((arg, index) => expressionType(arg) !== types[index])) {
    throw new ProgramError("Giá trị gắn vào khối thiết bị không đúng kiểu.", node.blockId);
  }
}

function expressionType(node: Expr): ValueType {
  if (node.kind === "ichiRead") return ichiValueType[node.dataType];
  if (node.kind === "ichiConnected") return "boolean";
  if (node.kind === "kitExpression") return node.output;
  if (node.kind === "peripheralRead") {
    const [output, ...types] = peripheralReads[node.op];
    checkArguments(node, types);
    return output;
  }
  if (node.kind === "logic" || node.kind === "not") {
    const operands = node.kind === "logic" ? [node.left, node.right] : [node.operand];
    if (operands.some((operand) => expressionType(operand) !== "boolean")) {
      throw new ProgramError("Phép logic cần giá trị đúng hoặc sai.", node.blockId);
    }
    return "boolean";
  }
  if (node.kind === "abs" && expressionType(node.operand) !== "number") {
    throw new ProgramError("Trị tuyệt đối cần giá trị số.", node.blockId);
  }
  if (node.kind === "compare") {
    const left = expressionType(node.left);
    const right = expressionType(node.right);
    if (left !== right || (left !== "number" && node.op !== "EQ" && node.op !== "NE")) {
      throw new ProgramError("So sánh cần hai giá trị cùng kiểu. So sánh thứ tự cần hai số.", node.blockId);
    }
    return "boolean";
  }
  if (node.kind === "math" || node.kind === "minmax") {
    if (expressionType(node.left) !== "number" || expressionType(node.right) !== "number") {
      throw new ProgramError("Phép toán và so sánh cần hai số.", node.blockId);
    }
  }
  if (node.kind === "text" || node.kind === "bleMessage") return "text";
  if (node.kind === "textLength" || node.kind === "textEmpty" || node.kind === "textJoin") {
    checkArguments({ args: node.kind === "textJoin" ? [node.left, node.right] : [node.operand], blockId: node.blockId },
      node.kind === "textJoin" ? ["text", "text"] : ["text"]);
    return node.kind === "textLength" ? "number" : node.kind === "textEmpty" ? "boolean" : "text";
  }
  if (node.kind === "round" && expressionType(node.operand) !== "number") throw new ProgramError("Làm tròn cần một số.", node.blockId);
  if (node.kind === "bleEventValue") return node.part === "number" ? "number" : "text";
  return ["boolean", "read", "compare", "bleConnected", "yoloButton", "roverLine", "roverLinePattern", "roverIrReceived"].includes(node.kind) ? "boolean" : "number";
}

function checkTypes(nodes: Statement[], inLoop = false) {
  for (const node of nodes) {
    if (node.kind === "peripheralCommand") checkArguments(node, peripheralCommands[node.op]);
    if ((node.kind === "bleConnect" || node.kind === "bleTypedSend") && node.name && expressionType(node.name) !== "text") {
      throw new ProgramError("Tên Bluetooth phải là văn bản.", node.blockId);
    }
    if (node.kind === "flow" && !inLoop) throw new ProgramError("Đặt khối thoát hoặc tiếp tục vào trong vòng lặp.", node.blockId);
    if (node.kind === "if" || node.kind === "while") {
      if (expressionType(node.test) !== "boolean") throw new ProgramError("Điều kiện phải là đúng hoặc sai.", node.blockId);
      if (node.kind === "if") {
        checkTypes(node.then, inLoop);
        checkTypes(node.otherwise, inLoop);
      } else checkTypes(node.body, true);
      continue;
    }
    if (node.kind === "count" || node.kind === "each") {
      const values = node.kind === "count" ? [node.from, node.to, node.step] : node.items;
      if (values.some((value) => expressionType(value) !== "number")) {
        throw new ProgramError("Vòng lặp này cần các giá trị số.", node.blockId);
      }
      checkTypes(node.body, true);
      continue;
    }
    if (node.kind === "bleReceive") checkTypes(node.body, inLoop);
    if (node.kind === "ichiSend") {
      const fractional = node.value.kind === "number" && !Number.isInteger(node.value.value);
      const floatPin = node.value.kind === "ichiRead" && node.value.dataType === "float";
      if (expressionType(node.value) !== ichiValueType[node.dataType] || (node.dataType === "integer" && (fractional || floatPin))) {
        throw new ProgramError(`Giá trị gửi lên V${node.pin} không đúng kiểu Datastream (${node.dataType}).`, node.blockId);
      }
      continue;
    }
    if (!("value" in node)) continue;
    const expected = node.kind === "write" ? "boolean" : node.kind === "bleSend" ? "text" : "number";
    if (expressionType(node.value) !== expected && node.kind !== "log" && node.kind !== "publish") {
      throw new ProgramError(expected === "number" ? "Khối này cần giá trị số." : expected === "text" ? "Khối này cần văn bản." : "Khối này cần giá trị đúng hoặc sai.", node.blockId);
    }
    if (node.kind === "repeat") checkTypes(node.body, true);
  }
}

export function validateProgram(input: unknown): Program {
  const pending = [{ value: input, depth: 0 }];
  let visited = 0;
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (++visited > 18_000 || depth > 85) throw new ProgramError("Chương trình quá lớn hoặc lồng quá sâu.");
    if (value && typeof value === "object") {
      for (const child of Object.values(value)) pending.push({ value: child, depth: depth + 1 });
    }
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path ?? [];
    let current: unknown = input;
    let id: string | undefined;
    for (const key of path) {
      if (!current || typeof current !== "object") break;
      const entry = current as Record<PropertyKey, unknown>;
      if (typeof entry.blockId === "string") id = entry.blockId;
      current = entry[key];
    }
    if (current && typeof current === "object" && "blockId" in current && typeof current.blockId === "string") id = current.blockId;
    throw new ProgramError("Khối hoặc giá trị ngoài phạm vi hỗ trợ.", id);
  }
  checkTypes(parsed.data.startup);
  checkTypes(parsed.data.forever);
  for (const event of parsed.data.events ?? []) checkTypes(event.body);
  for (const event of parsed.data.deviceEvents ?? []) checkTypes(event.body);
  for (const event of parsed.data.ichiEvents ?? []) checkTypes(event.body);
  return parsed.data;
}
