import type { Expr, KitBlock, Statement } from "@/core/ir/program";

type Call = (method: string, ...args: (number | string)[]) => string;
type Render = (value: Expr) => string;
const quote = (value: string) => JSON.stringify(value);

function kitArgs(node: KitBlock, render: Render) {
  return [quote(node.type), ...Object.values(node.fields).map(quote), ...Object.values(node.values).map(render)];
}

export function previewHardwareExpression(node: Expr, call: Call, render: Render): string | undefined {
  switch (node.kind) {
    case "kitExpression": return call("readExtension", ...kitArgs(node, render));
    case "peripheralRead": return call(node.op, ...node.args.map(render));
    case "yoloButton": return call("button", quote(node.button));
    case "bleConnected": return call("bleConnected");
    case "bleMessage": return call("bleMessage");
    case "bleEventValue": return call({ number: "bleEventNumber", text: "bleEventText", name: "bleEventName" }[node.part]);
    case "light": return call("lightPercent");
    case "adc": return call("analogRead", node.pin);
    case "read": return call("digitalRead", node.pin);
    case "roverDistance": return call("roverDistance");
    case "roverLine": return call("roverLine", node.index);
    case "roverLineValue": return call("roverLineValue", node.index);
    case "roverIrReceived": return call("roverIrReceived", node.code);
    case "roverLinePattern": return call("roverLinePattern", ...node.pattern);
  }
}

export function previewHardwareStatement(node: Statement, call: Call, render: Render): string | undefined {
  switch (node.kind) {
    case "kitStatement": return call("writeExtension", ...kitArgs(node, render));
    case "peripheralCommand": return call(node.op, ...node.args.map(render));
    case "yoloTone": return call("tone", node.frequency, node.ms);
    case "yoloClear": return call("clearDisplay");
    case "yoloImage": return call("showImage", quote(node.image));
    case "mode": return call("pinMode", node.pin, quote(node.mode));
    case "write": return call("digitalWrite", node.pin, render(node.value));
    case "pwm": case "servo": return call(node.kind, node.pin, render(node.value));
    case "motor": return call("motor", node.pin, node.reversePin, render(node.value));
    case "roverMove": return call("roverMove", quote(node.direction), node.speed, ...(node.ms === undefined ? [] : [node.ms]));
    case "roverStop": return call("roverStop");
    case "roverServo": return call("roverServo", node.port, node.angle);
    case "roverServo360": return call("roverServo360", node.port, node.speed);
    case "roverSpeedRatio": return call(node.save ? "roverSaveSpeedRatio" : "roverSpeedRatio", node.left, node.right);
    case "roverIrClear": return call("roverIrClear");
    case "roverRgb": return call("roverRgb", node.index, quote(node.color));
    case "roverWheels": return call("roverWheels", node.left, node.right);
    case "roverWhiteLed": return call("roverWhiteLed", node.index, node.state);
    case "bleStart": case "bleDisconnect": return call(node.kind);
    case "bleConnect": return call("bleConnect", ...(node.name ? [render(node.name)] : []));
    case "bleSend": return call("bleSend", render(node.value));
    case "bleTypedSend": return call("bleTypedSend", ...(node.name ? [render(node.name)] : []), render(node.value));
  }
}
