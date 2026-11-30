import type { JsonObject } from "@/types/studio";

const num = (n: number): JsonObject => ({ type: "kido_number", fields: { VALUE: n } });
const input = (block: JsonObject): JsonObject => ({ block });
const gpio = (value: boolean, next?: JsonObject): JsonObject => ({
  type: "kido_gpio_write", fields: { PIN: "2" },
  inputs: { VALUE: input({ type: "kido_boolean", fields: { VALUE: value ? "TRUE" : "FALSE" } }) },
  ...(next ? { next: { block: next } } : {}),
});
const delay = (ms: number, next?: JsonObject): JsonObject => ({
  type: "kido_delay", inputs: { MS: input(num(ms)) }, ...(next ? { next: { block: next } } : {}),
});
const workspace = (loop: JsonObject): JsonObject => ({
  blocks: { languageVersion: 0, blocks: [
    { type: "kido_start", x: 35, y: 35, inputs: { BODY: input({ type: "kido_gpio_mode", fields: { PIN: "2", MODE: "OUTPUT" } }) } },
    { type: "kido_forever", x: 35, y: 175, inputs: { BODY: input(loop) } },
  ] },
});

export const templates = [
  { id: "led", name: "Đèn LED nhấp nháy", category: "STEM", description: "Bật và tắt LED ngoài ảo GPIO2 mỗi 500 ms.", workspace: workspace(gpio(true, delay(500, gpio(false, delay(500))))) },
  { id: "auto-light", name: "Đèn tự động", category: "STEM", description: "Bật đèn khi cảm biến ánh sáng ảo xuống dưới 35%.", workspace: workspace({
    type: "kido_if", inputs: {
      TEST: input({ type: "kido_compare", fields: { OP: "LT" }, inputs: { A: input({ type: "kido_sensor" }), B: input(num(35)) } }),
      THEN: input(gpio(true)), ELSE: input(gpio(false)),
    }, next: { block: delay(125) },
  }) },
  { id: "weather", name: "Trạm thời tiết", category: "IoT", description: "Đọc nhiệt độ, độ ẩm và hiển thị dữ liệu." },
  { id: "servo", name: "Điều khiển servo", category: "Robotics", description: "Làm quen với góc quay và tín hiệu PWM." },
  { id: "obstacle", name: "Robot tránh vật cản", category: "Robotics", description: "Điều hướng theo khoảng cách đến vật cản." },
  { id: "home", name: "Nhà thông minh", category: "IoT", description: "Điều khiển đèn và quạt từ bảng IoT." },
] as const;
