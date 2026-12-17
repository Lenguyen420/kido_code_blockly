import { ProgramError, type KitBlock } from "@/core/ir/program";
import { roverRemoteCodes } from "../rover/remote";
import type { KitPythonContext } from "../contract";

export function homebitReceiver(pin: string, context: KitPythonContext) {
  if (!/^\d+$/.test(pin)) throw new ProgramError("Chọn chân P trên Yolo:Bit cho mắt hồng ngoại HOME:BIT.");
  const receiver = `_kido_home_ir_${pin}`;
  context.reserve("Timer(3)", `hồng ngoại HOME:BIT V3 tại P${pin}`);
  context.use("home-ir-driver", ["from machine import Pin", "from homebit3_ir_receiver import IR_RX"], "homebit3_ir_receiver.py");
  context.use(receiver, [`${receiver} = IR_RX(Pin(_kido_yolo.pin${pin}.pin, Pin.IN))`]);
  context.start(`${receiver}.start()`);
  context.cleanup(`${receiver}.stop()`);
  return receiver;
}

export function emitHomebit(block: KitBlock, input: (name: string) => string, context: KitPythonContext) {
  const { fields, type } = block;
  if (fields.PIN !== undefined && !/^\d+$/.test(fields.PIN)) throw new ProgramError("Chọn chân P của Yolo:Bit cho khối HOME:BIT.");
  const pin = `_kido_yolo.pin${fields.PIN}`;
  const dht = () => context.use("home-dht", ["from homebit3_dht20 import DHT20", "_kido_home_dht = DHT20()"], "homebit3_dht20.py");
  const lcd = () => context.use("home-lcd", ["from homebit3_lcd1602 import LCD1602", "_kido_home_lcd = LCD1602()"], "homebit3_lcd1602.py");
  switch (type) {
    case "kido_homebit_fire": return `(${pin}.read_digital() == 0)`;
    case "kido_homebit_motion": return `(${pin}.read_digital() == 1)`;
    case "kido_homebit_light": return `round(${pin}.read_analog() * 100 / 4095)`;
    case "kido_homebit_dht_measure": dht(); return "_kido_home_dht.read_dht20()";
    case "kido_homebit_dht_read": dht(); return `_kido_home_dht.dht20_${fields.DATA}()`;
    case "kido_homebit_lcd_backlight": lcd(); return `_kido_home_lcd.backlight_${fields.STATE}()`;
    case "kido_homebit_lcd_clear": lcd(); return "_kido_home_lcd.clear()";
    case "kido_homebit_lcd_display":
      lcd();
      return `_kido_home_lcd.move_to(max(0, min(15, int(${input("X")}))), max(0, min(1, int(${input("Y")}))))\n_kido_home_lcd.putstr(str(${input("TEXT")}))`;
    case "kido_homebit_fan":
      context.cleanup(`${pin}.write_analog(0)`);
      return `${pin}.write_analog(round(max(0, min(100, ${input("SPEED")})) * 1023 / 100))`;
    case "kido_homebit_rgb": {
      const name = `_kido_home_rgb_${fields.PIN}`;
      context.use("home-rgb-driver", ["from homebit3_rgbled import RGBLed"], "homebit3_rgbled.py");
      context.use(name, [`${name} = RGBLed(${pin}.pin, 4)`]);
      const rgb = [1, 3, 5].map((offset) => parseInt(fields.COLOR.slice(offset, offset + 2), 16));
      return `${name}.show(${fields.INDEX}, (${rgb.join(", ")}))`;
    }
    case "kido_homebit_alarm":
      context.use("music", ["import music"]);
      return 'music.play(["A5:1", "E5:1"], wait=True)';
    case "kido_homebit_ir_button": return String(roverRemoteCodes[fields.BUTTON as keyof typeof roverRemoteCodes]);
    case "kido_homebit_ir_received": return `(${homebitReceiver(fields.PIN, context)}.get_code() == ${roverRemoteCodes[fields.BUTTON as keyof typeof roverRemoteCodes]})`;
    case "kido_homebit_ir_clear": return `${homebitReceiver(fields.PIN, context)}.clear_code()`;
    default: throw new ProgramError("Khối HOME:BIT V3 chưa có trình tạo mã.");
  }
}
