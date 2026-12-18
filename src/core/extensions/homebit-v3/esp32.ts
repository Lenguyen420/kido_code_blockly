import { ProgramError, type Expr, type KitBlock, type Program } from "@/core/ir/program";
import { roverRemoteCodes } from "../rover/remote";

type Esp32Board = "esp32-devkit-v1" | "esp32-s3" | "esp32-c3";
type HomebitBlock = KitBlock & { blockId?: string };

function available(board: Esp32Board, pin: number, output = false) {
  if (!Number.isInteger(pin) || pin < 0) return false;
  switch (board) {
    case "esp32-devkit-v1":
      return ([0, 2, 4, 5].includes(pin) || (pin >= 12 && pin <= 19) || [21, 22, 23, 25, 26, 27, 32, 33].includes(pin) ||
        (!output && [34, 35, 36, 37, 38, 39].includes(pin)));
    case "esp32-s3": return pin <= 48 && (pin < 22 || pin >= 38) && pin !== 43 && pin !== 44 && (!output || pin !== 46);
    case "esp32-c3": return pin <= 19 && (pin < 12 || pin > 17);
  }
}

export function createHomebitEsp32(board: Esp32Board, peripherals: Program["esp32Peripherals"]) {
  const rgb = new Set<number>();
  let ir: number | undefined;
  let dht = false;
  let lcd = false;
  let used = false;
  const claimed = new Map<number, string>();
  function claim(pin: number | undefined, purpose: string, output: boolean, blockId?: string) {
    if (pin === undefined || !available(board, pin, output)) throw new ProgramError(`Chọn GPIO hợp lệ cho ${purpose} trên bo ESP32.`, blockId);
    const owner = claimed.get(pin);
    if (owner && owner !== purpose) throw new ProgramError(`GPIO ${pin} đang dùng cho ${owner}. Chọn GPIO khác cho ${purpose}.`, blockId);
    claimed.set(pin, purpose);
    return pin;
  }

  function gpio(block: HomebitBlock, purpose: string, output = false) {
    const value = block.fields.PIN;
    return claim(value && /^G\d{1,2}$/.test(value) ? Number(value.slice(1)) : undefined, purpose, output, block.blockId);
  }

  function receiver(block: HomebitBlock) {
    used = true;
    const value = gpio(block, "mắt hồng ngoại HOME:BIT");
    if (ir !== undefined && ir !== value) throw new ProgramError("Dùng cùng một GPIO cho các khối hồng ngoại HOME:BIT.", block.blockId);
    ir = value;
    return "_kido_home_ir";
  }

  function needI2c(device: "lcd" | "dht", blockId?: string) {
    const pins = peripherals?.homebitI2c;
    if (!pins) throw new ProgramError("Thêm khối HOME:BIT I²C vào vùng lập trình và chọn GPIO SDA/SCL.", blockId);
    claim(pins.sda, "SDA HOME:BIT", true, blockId);
    claim(pins.scl, "SCL HOME:BIT", true, blockId);
    if (device === "lcd") lcd = true;
    else dht = true;
  }

  function render(block: HomebitBlock, expression: (value: Expr) => string, receivedIr?: string): string {
    used = true;
    const field = block.fields;
    const input = (name: string) => {
      const value = block.values[name];
      if (!value) throw new ProgramError("Thiếu đầu vào " + name + " của khối HOME:BIT.", block.blockId);
      return expression(value);
    };
    const remote = () => {
      if (!Object.hasOwn(roverRemoteCodes, field.BUTTON)) throw new ProgramError("Nút hồng ngoại HOME:BIT không hợp lệ.", block.blockId);
      return roverRemoteCodes[field.BUTTON as keyof typeof roverRemoteCodes];
    };
    switch (block.type) {
      case "kido_homebit_fire": return `(!kido_read<${gpio(block, "cảm biến lửa HOME:BIT")}>())`;
      case "kido_homebit_motion": return `kido_read<${gpio(block, "cảm biến chuyển động HOME:BIT")}>()`;
      case "kido_homebit_light": {
        const pin = gpio(block, "cảm biến ánh sáng HOME:BIT");
        const adc = board === "esp32-devkit-v1" ? [0, 2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 37, 38, 39].includes(pin)
          : board === "esp32-s3" ? pin >= 1 && pin <= 20 : pin <= 4;
        if (!adc) throw new ProgramError("Chọn một GPIO đọc ADC cho cảm biến ánh sáng HOME:BIT.", block.blockId);
        return `round(kido_light_percent<${pin}>())`;
      }
      case "kido_homebit_dht_measure":
        needI2c("dht", block.blockId);
        return "_kido_home_bus.measure()";
      case "kido_homebit_dht_read":
        needI2c("dht", block.blockId);
        if (field.DATA !== "temperature" && field.DATA !== "humidity") throw new ProgramError("Chọn nhiệt độ hoặc độ ẩm DHT20.", block.blockId);
        return `_kido_home_bus.read_${field.DATA}()`;
      case "kido_homebit_lcd_backlight":
        needI2c("lcd", block.blockId);
        return `_kido_home_bus.backlight(${field.STATE === "on"})`;
      case "kido_homebit_lcd_clear":
        needI2c("lcd", block.blockId);
        return "_kido_home_bus.clear()";
      case "kido_homebit_lcd_display":
        needI2c("lcd", block.blockId);
        return `_kido_home_bus.display(${input("X")}, ${input("Y")}, ${input("TEXT")})`;
      case "kido_homebit_fan":
        return `kido_signal<${gpio(block, "quạt HOME:BIT", true)}, kido_live::pwm>(${input("SPEED")})`;
      case "kido_homebit_rgb": {
        const pin = gpio(block, "đèn RGB HOME:BIT", true);
        if (!/^[0-4]$/.test(field.INDEX) || !/^#[0-9a-f]{6}$/i.test(field.COLOR)) throw new ProgramError("Vị trí hoặc màu RGB HOME:BIT không hợp lệ.", block.blockId);
        rgb.add(pin);
        return `_kido_home_rgb_${pin}.show(${field.INDEX}, 0x${field.COLOR.slice(1)})`;
      }
      case "kido_homebit_alarm": {
        if (peripherals?.buzzer === undefined) throw new ProgramError("Thêm khối loa thụ động ESP32 để phát còi HOME:BIT.", block.blockId);
        const pin = claim(peripherals?.buzzer, "còi HOME:BIT", true, block.blockId);
        return `kido_play_tone<${pin}>(880.0, 125.0)\nkido_play_tone<${pin}>(659.25, 125.0)`;
      }
      case "kido_homebit_ir_button": return remote() + ".0";
      case "kido_homebit_ir_received": {
        const name = receiver(block);
        return `(${receivedIr ?? name + ".get()"} == ${remote()})`;
      }
      case "kido_homebit_ir_clear": return receiver(block) + ".clear()";
      default: throw new ProgramError("Khối HOME:BIT V3 chưa được hỗ trợ trên ESP32.", block.blockId);
    }
  }

  function setup() {
    const pins = peripherals?.homebitI2c;
    if (peripherals?.matrix && claimed.has(peripherals.matrix.pin)) throw new ProgramError("GPIO của ma trận LED trùng với một thiết bị HOME:BIT.");
    if (peripherals?.buttons && (claimed.has(peripherals.buttons.a) || claimed.has(peripherals.buttons.b))) {
      throw new ProgramError("GPIO của nút ESP32 trùng với một thiết bị HOME:BIT.");
    }
    if (peripherals?.buzzer !== undefined && claimed.has(peripherals.buzzer) && claimed.get(peripherals.buzzer) !== "còi HOME:BIT") {
      throw new ProgramError("GPIO của loa ESP32 trùng với một thiết bị HOME:BIT.");
    }
    const devices: string[] = [];
    const initialize: string[] = [];
    if (pins && (dht || lcd)) {
      devices.push(`  KidoHomebitI2c<${pins.sda}, ${pins.scl}, ${pins.lcdAddress}> _kido_home_bus;`);
      initialize.push(`    if (!_kido_home_bus.begin(${dht}, ${lcd})) { kido_log(std::string_view("Kiem tra ket noi I2C HOME:BIT")); return false; }`);
    }
    for (const pin of rgb) {
      devices.push(`  KidoHomebitRgb<${pin}> _kido_home_rgb_${pin};`);
      initialize.push(`    if (!_kido_home_rgb_${pin}.begin()) { kido_log(std::string_view("Khong khoi tao duoc RGB HOME:BIT")); return false; }`);
    }
    if (ir !== undefined) {
      devices.push(`  KidoHomebitIr<${ir}> _kido_home_ir;`);
      initialize.push('    if (!_kido_home_ir.begin()) { kido_log(std::string_view("Khong khoi tao duoc hong ngoai HOME:BIT")); return false; }');
    }
    return { devices, initialize };
  }
  return { render, receiver, setup, get used() { return used; } };
}
