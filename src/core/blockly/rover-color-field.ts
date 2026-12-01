import * as Blockly from "blockly";

const palette = [
  ["Đỏ", "#FF0000"], ["Xanh lá", "#00FF00"], ["Xanh dương", "#0000FF"],
  ["Vàng", "#FFFF00"], ["Xanh da trời", "#33CCFF"], ["Trắng", "#FFFFFF"], ["Tắt", "#000000"],
] as const;
const customOption = "custom";

function swatch(label: string, color: string) {
  if (typeof document === "undefined") return label;
  const option = document.createElement("span");
  option.className = "kido-color-option";
  option.title = label;
  const sample = document.createElement("span");
  sample.className = "kido-color-swatch";
  sample.style.backgroundColor = color;
  sample.setAttribute("aria-hidden", "true");
  option.append(sample, label);
  return option;
}

export class RoverColorField extends Blockly.FieldDropdown {
  constructor(color: string) {
    super(function () {
      const options: [string | HTMLElement, string][] = palette.map(([name, value]) => [swatch(name, value), value]);
      const current = this.getValue();
      if (current && !palette.some(([, value]) => value === current)) {
        options.push([swatch("Màu " + current, current), current]);
      }
      return [...options, ["Màu tùy chỉnh…", customOption]];
    });
    this.setValue(color);
  }

  static override fromJson(options: Blockly.FieldDropdownConfig & { color?: string }) {
    return new RoverColorField(options.color ?? "#33CCFF");
  }

  override getOptions() {
    // The restored color may be absent from the presets, so include the current value before rendering.
    return super.getOptions(false);
  }

  protected override doClassValidation_(value?: string) {
    return value && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
  }

  protected override onItemSelected_(menu: Blockly.Menu, item: Blockly.MenuItem) {
    if (item.getValue() !== customOption) {
      super.onItemSelected_(menu, item);
      return;
    }
    Blockly.dialog.prompt("Nhập mã màu dạng #RRGGBB, ví dụ #FF0000 cho màu đỏ.", this.getValue() ?? "#33CCFF", (result) => {
      if (result === null) return;
      const color = this.doClassValidation_(result.trim());
      if (color) this.setValue(color);
      else Blockly.dialog.alert("Mã màu cần có dấu # và 6 ký tự từ 0–9 hoặc A–F.");
    });
  }
}
