import type { ExtensionManifest } from "../contract";
import { boardIds } from "@/core/boards/profiles";

export const homebitDriverApis = {
  "homebit3_dht20.py": ["DHT20", "DHT20.read_dht20", "DHT20.dht20_temperature", "DHT20.dht20_humidity"],
  "homebit3_lcd1602.py": ["LCD1602", "LCD1602.move_to", "LCD1602.putstr", "LCD1602.clear", "LCD1602.backlight_on", "LCD1602.backlight_off"],
  "homebit3_ir_receiver.py": ["IR_RX", "IR_RX.start", "IR_RX.stop", "IR_RX.get_code", "IR_RX.clear_code"],
  "homebit3_rgbled.py": ["RGBLed", "RGBLed.show"],
} as const;

export const homebitManifest = {
  id: "homebit-v3", version: "1.0.0", label: "HOME:BIT V3",
  category: "Nhà thông minh", tags: "homebit nhà thông minh dht20 lcd rgb quạt lửa ánh sáng chuyển động hồng ngoại",
  description: "Các khối cho cảm biến, LCD, đèn RGB, quạt, còi và điều khiển hồng ngoại của bộ HOME:BIT V3.",
  boardIds,
  capabilities: {
    hardware: "Yolo:Bit và Rover dùng driver .py. ESP32 dùng GPIO của bo và khối cấu hình I²C HOME:BIT khi cần.",
    exportCode: "MicroPython cho Yolo:Bit/Rover và firmware ESP-IDF hoặc PlatformIO cho ESP32.",
  },
  upstream: {
    repository: "https://github.com/AITT-VN/yolobit_homebit_v3",
    revision: "b49263e19542257f9164def9856b8123332674d0",
    licenseStatus: "Repo upstream chưa công bố giấy phép chung. Các khối Kido được viết riêng. Chọn tệp driver hợp lệ từ bản thư viện bạn có để cài lên bo.",
  },
} as const satisfies ExtensionManifest;
