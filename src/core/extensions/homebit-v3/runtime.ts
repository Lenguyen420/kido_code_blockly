import { ProgramError, type Expr, type KitBlock } from "@/core/ir/program";
import type { Runtime } from "@/core/runtime/interpreter";
import type { ChannelValue } from "@/types/studio";
import { roverRemoteCodes } from "../rover/remote";

type Block = KitBlock & { blockId?: string };

export function createHomebitRuntime(runtime: Runtime, wait: (ms: number) => Promise<void>) {
  let measured = false;
  const hardware = runtime.hardware;
  const firmwareOnly = (block: Block) => new ProgramError("Hãy nạp chương trình ESP32 để chạy khối HOME:BIT này trên thiết bị.", block.blockId);

  function pin(block: Block) {
    const value = block.fields.PIN;
    if (!value || !/^G\d{1,2}$/.test(value)) throw new ProgramError("Chọn GPIO ESP32 cho khối HOME:BIT.", block.blockId);
    return Number(value.slice(1));
  }

  return {
    async read(block: Block): Promise<ChannelValue> {
      switch (block.type) {
        case "kido_homebit_fire": return hardware ? !await hardware.read(pin(block)) : false;
        case "kido_homebit_motion": return hardware ? hardware.read(pin(block)) : false;
        case "kido_homebit_light": return hardware ? Math.round(await hardware.adc(pin(block)) * 100 / 4095) : runtime.light();
        case "kido_homebit_dht_read":
          if (hardware) throw firmwareOnly(block);
          if (!measured) throw new ProgramError("Hãy đo DHT20 trước khi đọc giá trị.", block.blockId);
          return block.fields.DATA === "temperature" ? 25 : 50;
        case "kido_homebit_ir_button": {
          if (!Object.hasOwn(roverRemoteCodes, block.fields.BUTTON)) throw new ProgramError("Nút HOME:BIT không hợp lệ.", block.blockId);
          return roverRemoteCodes[block.fields.BUTTON as keyof typeof roverRemoteCodes];
        }
        case "kido_homebit_ir_received": if (!hardware) return false; break;
      }
      throw firmwareOnly(block);
    },
    async command(block: Block, expression: (node: Expr) => Promise<ChannelValue>) {
      if (hardware && block.type !== "kido_homebit_fan") throw firmwareOnly(block);
      const log = (value: string) => runtime.log("HOME:BIT V3 · " + value);
      switch (block.type) {
        case "kido_homebit_fan": {
          const speed = Math.max(0, Math.min(100, Number(await expression(block.values.SPEED))));
          if (hardware) await hardware.pwm(pin(block), speed);
          else log(`quạt ${speed}%`);
          break;
        }
        case "kido_homebit_dht_measure":
          await wait(80);
          measured = true;
          break;
        case "kido_homebit_lcd_backlight": log(block.fields.STATE === "on" ? "bật đèn nền LCD" : "tắt đèn nền LCD"); break;
        case "kido_homebit_lcd_clear": log("xóa LCD"); break;
        case "kido_homebit_lcd_display": log("LCD " + String(await expression(block.values.TEXT))); break;
        case "kido_homebit_rgb": log(`RGB ${block.fields.INDEX === "0" ? "tất cả" : block.fields.INDEX} · ${block.fields.COLOR}`); break;
        case "kido_homebit_alarm":
          runtime.tone?.(880, 125);
          await wait(125);
          runtime.tone?.(659.25, 125);
          await wait(125);
          break;
        case "kido_homebit_ir_clear": break;
        default: throw firmwareOnly(block);
      }
    },
  };
}
