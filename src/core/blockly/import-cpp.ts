import { isSupportedWorkspace } from "./workspace-schema";
import { workspaceToProgram } from "./translate";
import { ProgramError } from "@/core/ir/program";
import type { JsonObject } from "@/types/studio";

const tokenPattern = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:[^"\\\r\n]|\\[^\r\n])*"|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*(?:(?:::|\.)[A-Za-z_]\w*)*|==|!=|<=|>=|&&|\|\||\+\+|[{}();,=+*\/!<>?:-])/gy;
const math = new Map([["+", "ADD"], ["-", "MINUS"], ["*", "MULTIPLY"], ["/", "DIVIDE"]]);
const compare = new Map([["==", "EQ"], ["!=", "NE"], ["<", "LT"], ["<=", "LE"], [">", "GT"], [">=", "GE"]]);
const precedence = new Map([["||", 1], ["&&", 2], ["==", 3], ["!=", 3], ["<", 4], ["<=", 4], [">", 4], [">=", 4],
  ["+", 5], ["-", 5], ["*", 6], ["/", 6]]);
function block(type: string, fields: JsonObject = {}, inputs: Record<string, JsonObject | undefined> = {}): JsonObject {
  const connections: JsonObject = {};
  for (const [name, value] of Object.entries(inputs)) {
    if (value) connections[name] = { block: value };
  }
  return { type, fields, inputs: connections };
}
const numberBlock = (value: number) => block("math_number", { NUM: value });
const booleanBlock = (value: boolean) => block("logic_boolean", { BOOL: value ? "TRUE" : "FALSE" });

function chain(blocks: JsonObject[]) {
  return blocks.reduceRight<JsonObject | undefined>((next, current) => next ? { ...current, next: { block: next } } : current, undefined);
}

type Token = { text: string; line: number };

function tokenize(source: string, firstLine: number) {
  if (source.length > 250_000) throw new ProgramError("Mã C++ vượt quá giới hạn kích thước.");
  const tokens: Token[] = [];
  let line = firstLine;
  let offset = 0;
  const pattern = new RegExp(tokenPattern);
  while (offset < source.length) {
    const match = pattern.exec(source);
    if (!match) throw new ProgramError(`Dòng ${line} có ký tự hoặc cú pháp C++ chưa hỗ trợ.`);
    const [text] = match;
    offset = pattern.lastIndex;
    if (!/^\s|^\/\/|^\/\*/.test(text)) tokens.push({ text, line });
    line += text.split("\n").length - 1;
    if (tokens.length > 16_000) throw new ProgramError("Mã C++ có quá nhiều thành phần.");
  }
  return tokens;
}

class ArduinoParser {
  private index = 0;
  private readonly constants = new Map<string, number>();
  private readonly variables = new Set<string>();

  constructor(private readonly tokens: Token[], private readonly generated: boolean) {}

  private get token() { return this.tokens[this.index]?.text ?? ""; }
  private fail(message: string): never {
    throw new ProgramError(`Dòng ${this.tokens[this.index]?.line ?? this.tokens.at(-1)?.line ?? 1}. ${message}`);
  }
  private accept(text: string) {
    if (this.token !== text) return false;
    this.index++;
    return true;
  }
  private expect(text: string) {
    if (!this.accept(text)) this.fail(`Cần “${text}”, gặp “${this.token || "hết mã"}”.`);
  }
  private take() {
    if (!this.token) this.fail("Mã C++ kết thúc quá sớm.");
    return this.tokens[this.index++].text;
  }
  private identifier() {
    if (!/^[a-zA-Z_]\w*$/.test(this.token)) this.fail("Cần tên hợp lệ.");
    return this.take();
  }
  private numericValue() {
    const text = this.token;
    const value = this.constants.get(text) ?? (/^(?:\d|\.\d)/.test(text) ? Number(text) : NaN);
    if (!Number.isFinite(value) || Math.abs(value) > 1e9) this.fail("Cần số hoặc hằng số đã khai báo.");
    this.take();
    return value;
  }
  private pin() {
    const value = this.numericValue();
    if (!Number.isInteger(value) || value < 0 || value > 48) this.fail("GPIO phải là số nguyên từ 0 đến 48.");
    return value;
  }

  private atom(depth: number): JsonObject {
    if (depth > 24) this.fail("Biểu thức lồng quá sâu.");
    if (this.accept("(")) {
      if (this.accept("double")) {
        this.expect(")");
        return this.atom(depth + 1);
      }
      const value = this.expression(1, depth + 1);
      this.expect(")");
      return value;
    }
    if (this.accept("!")) return block("logic_negate", {}, { BOOL: this.atom(depth + 1) });
    if (this.accept("-")) return numberBlock(-this.numericValue());
    if (this.token === "true" || this.token === "HIGH") { this.take(); return booleanBlock(true); }
    if (this.token === "false" || this.token === "LOW") { this.take(); return booleanBlock(false); }
    if (this.token.startsWith('"')) {
      try { return block("text", { TEXT: JSON.parse(this.take()) as string }); }
      catch { this.fail("Chuỗi cần dùng ký tự thoát được hỗ trợ."); }
    }
    if (/^(?:\d|\.\d)/.test(this.token) || this.constants.has(this.token)) return numberBlock(this.numericValue());
    const name = this.take();
    if (this.variables.has(name)) return block("kido_variable", { NAME: name });
    if (name === "lightPercent") {
      this.expect("("); this.expect(")");
      return block("kido_sensor");
    }
    if (name === "analogRead" || name === "digitalRead" || name === "kido::digitalRead") {
      this.expect("(");
      const pin = this.pin();
      this.expect(")");
      const read = block(name === "analogRead" ? "kido_adc_read" : "kido_gpio_read", { PIN: pin });
      // Arduino digitalRead compared to HIGH or LOW produces the same Boolean as Blockly.
      if (name === "digitalRead" && this.accept("==")) {
        if (this.accept("LOW")) return block("logic_negate", {}, { BOOL: read });
        this.expect("HIGH");
      }
      return read;
    }
    this.fail(`Giá trị hoặc hàm “${name}” chưa có khối tương ứng.`);
  }

  private expression(minimum = 1, depth = 0): JsonObject {
    let left = this.atom(depth);
    while ((precedence.get(this.token) ?? 0) >= minimum) {
      const operator = this.take();
      if (operator === "/" && !this.generated) this.fail("Phép chia C++ có quy tắc làm tròn riêng và chưa được hỗ trợ.");
      const right = this.expression(precedence.get(operator)! + 1, depth + 1);
      const fields = { OP: math.get(operator) ?? compare.get(operator) ?? (operator === "&&" ? "AND" : "OR") };
      const type = math.has(operator) ? "math_arithmetic" : compare.has(operator) ? "logic_compare" : "logic_operation";
      left = block(type, fields, { A: left, B: right });
    }
    return left;
  }

  private body(depth: number, inSetup = false) {
    if (depth > 24) this.fail("Các khối lồng quá sâu.");
    this.expect("{");
    const statements: JsonObject[] = [];
    while (!this.accept("}")) {
      const statement = this.statement(depth, inSetup && statements.length === 0);
      if (statement) statements.push(statement);
      if (statements.length > 500) this.fail("Có quá nhiều lệnh trong một chuỗi.");
    }
    return statements;
  }

  private statement(depth: number, setupFirst = false): JsonObject | undefined {
    if (depth > 24) this.fail("Các khối lồng quá sâu.");
    const name = this.take();
    if (name === "break" || name === "continue") {
      this.expect(";");
      return block("kido_loop_flow", { FLOW: name.toUpperCase() });
    }
    if (this.variables.has(name)) {
      this.expect("=");
      const value = this.expression();
      this.expect(";");
      return block("kido_set", { NAME: name }, { VALUE: value });
    }
    this.expect("(");
    if (name === "for") return this.repeat(depth);
    if (name === "if" || name === "while") {
      const test = this.expression();
      this.expect(")");
      const body = this.controlBody(depth + 1, this.generated && name === "while");
      if (name === "while") return block("kido_while", { MODE: "WHILE" }, { TEST: test, BODY: body });
      const alternative = this.accept("else") ? this.controlBody(depth + 1) : undefined;
      return block("kido_if", {}, { TEST: test, THEN: body, ELSE: alternative });
    }
    let result: JsonObject | undefined;
    switch (name) {
      case "pinMode": case "kido::pinMode": {
        const pin = this.pin();
        this.expect(",");
        const mode = this.take().replace(/^"(INPUT|OUTPUT)"$/, "$1");
        if (mode !== "INPUT" && mode !== "OUTPUT") this.fail("Chế độ GPIO được hỗ trợ là INPUT và OUTPUT.");
        result = block("kido_gpio_mode", { PIN: pin, MODE: mode });
        break;
      }
      case "digitalWrite": case "kido::digitalWrite": {
        const pin = this.pin();
        this.expect(",");
        let value = this.expression();
        if (this.accept("?")) { this.expect("HIGH"); this.expect(":"); this.expect("LOW"); }
        if (value.type === "math_number") {
          const level = (value.fields as JsonObject).NUM;
          if (level !== 0 && level !== 1) this.fail("Mức GPIO cần là HIGH, LOW, 0, 1 hoặc biểu thức đúng/sai.");
          value = booleanBlock(level === 1);
        }
        result = block("kido_gpio_write", { PIN: pin }, { VALUE: value });
        break;
      }
      case "pwm": case "servo": case "kido::pwm": case "kido::servo": {
        const pin = this.pin();
        this.expect(",");
        result = block(name.endsWith("pwm") ? "kido_pwm" : "kido_servo", { PIN: pin }, { VALUE: this.expression() });
        break;
      }
      case "delay": {
        if (this.generated && this.token === "(" && this.tokens[this.index + 1]?.text === "unsigned") {
          for (const marker of ["(", "unsigned", "long", ")", "max", "(", "0.0", ",", "(", "double", ")", "("]) this.expect(marker);
          result = block("kido_delay", {}, { MS: this.expression() });
          this.expect(")"); this.expect(")");
        } else result = block("kido_delay", {}, { MS: this.expression() });
        break;
      }
      case "Serial.println":
        result = block("kido_log", {}, { VALUE: this.expression() });
        break;
      case "Serial.begin":
        if (!setupFirst || this.numericValue() !== 115200) this.fail("Chỉ hỗ trợ Serial.begin(115200) ở đầu setup.");
        break;
      default: this.fail(`Lệnh “${name}” chưa có khối tương ứng.`);
    }
    this.expect(")"); this.expect(";");
    return result;
  }

  private repeat(depth: number) {
    this.expect("int");
    const counter = this.identifier();
    if (this.variables.has(counter) || this.constants.has(counter)) this.fail("Biến đếm phải là biến cục bộ riêng.");
    this.expect("="); this.expect("0");
    let count: JsonObject;
    if (this.generated && this.accept(",")) {
      const bound = this.identifier();
      for (const marker of ["=", "(", "int", ")", "("]) this.expect(marker);
      count = this.expression();
      for (const marker of [")", ";", counter, "<", bound]) this.expect(marker);
    } else {
      for (const marker of [";", counter, "<"]) this.expect(marker);
      const bound = this.numericValue();
      if (!Number.isInteger(bound) || bound < 0) this.fail("Vòng lặp for cần giới hạn là số nguyên không âm.");
      count = numberBlock(bound);
    }
    this.expect(";");
    if (this.accept("++")) this.expect(counter);
    else { this.expect(counter); this.expect("++"); }
    this.expect(")");
    return block("kido_repeat", {}, { COUNT: count, BODY: this.controlBody(depth + 1) });
  }

  private controlBody(depth: number, removeGeneratedPause = false) {
    if (this.token !== "{") return this.statement(depth);
    const startsWithPause = this.tokens.slice(this.index + 1, this.index + 6).map(({ text }) => text).join(" ") === "delay ( 5 ) ;";
    const body = this.body(depth);
    if (removeGeneratedPause && startsWithPause) body.shift();
    return chain(body);
  }

  parse(): JsonObject {
    const roots: JsonObject[] = [];
    const sections = new Set<string>();
    while (this.token) {
      if (this.token.startsWith("#")) {
        if (!/^#\s*include\s*<Arduino\.h>\s*$/.test(this.take())) this.fail("Chỉ hỗ trợ khai báo #include <Arduino.h>.");
      } else if (this.accept("const")) {
        const integer = this.accept("int");
        if (!integer && !this.accept("double")) this.fail("Hằng số phải có kiểu int hoặc double.");
        const name = this.identifier();
        if (this.constants.has(name) || this.variables.has(name)) this.fail(`Tên “${name}” đã được dùng.`);
        this.expect("=");
        const sign = this.accept("-") ? -1 : 1;
        const value = sign * this.numericValue();
        if (integer && !Number.isInteger(value)) this.fail("Hằng số kiểu int cần giá trị nguyên.");
        this.constants.set(name, value);
        this.expect(";");
      } else if (this.accept("double")) {
        const name = this.identifier();
        if (!/^v[1-5]$/.test(name) || this.variables.has(name) || this.constants.has(name)) this.fail("Blockly dùng các biến số v1 đến v5.");
        this.expect("=");
        if (this.numericValue() !== 0) this.fail("Biến toàn cục phải khởi tạo bằng 0, có thể đặt giá trị trong setup.");
        this.expect(";");
        this.variables.add(name);
      } else if (this.accept("void")) {
        const section = this.identifier();
        if ((section !== "setup" && section !== "loop") || sections.has(section)) this.fail("Chỉ hỗ trợ một hàm setup và một hàm loop.");
        sections.add(section);
        this.expect("("); this.expect(")");
        const body = this.body(0, section === "setup");
        const lastTokens = this.tokens.slice(this.index - 6, this.index - 1).map(({ text }) => text);
        if (this.generated && section === "loop" && lastTokens.join(" ") === "delay ( 1 ) ;") body.pop();
        roots.push({ ...block(section === "setup" ? "kido_start" : "kido_forever", {}, { BODY: chain(body) }),
          x: section === "setup" ? 32 : 400, y: 32 });
      } else {
        if (sections.size) this.fail("Đặt các lệnh bên trong setup hoặc loop.");
        const body: JsonObject[] = [];
        while (this.token) {
          const statement = this.statement(0);
          if (statement) body.push(statement);
          if (body.length > 500) this.fail("Có quá nhiều lệnh trong một chuỗi.");
        }
        roots.push({ ...block("kido_start", {}, { BODY: chain(body) }), x: 32, y: 32 });
      }
    }
    if (!roots.length) this.fail("Hãy nhập lệnh Arduino hoặc hàm setup và loop.");
    return { blocks: { languageVersion: 0, blocks: roots } };
  }
}

export function importArduinoCpp(source: string, generatedPreamble: string) {
  const normalized = source.replace(/\r\n/g, "\n");
  const generated = generatedPreamble.length > 0 && normalized.startsWith(generatedPreamble);
  const preamble = generated ? generatedPreamble : "";
  const tokens = tokenize(normalized.slice(preamble.length), 1 + (preamble.match(/\n/g)?.length ?? 0));
  const workspace = new ArduinoParser(tokens, generated).parse();
  if (!isSupportedWorkspace(workspace)) throw new ProgramError("Chương trình vượt quá giới hạn số khối.");
  workspaceToProgram(workspace);
  return workspace;
}
