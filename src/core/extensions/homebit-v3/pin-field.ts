import * as Blockly from "blockly";

export const homebitPinField = "kido_field_homebit_pin";

export class HomebitPinField extends Blockly.FieldDropdown {
  static override fromJson(config: Parameters<typeof Blockly.FieldDropdown.fromJson>[0] & {
    defaultValue?: string;
  }) {
    const field = super.fromJson(config);
    if (config.defaultValue !== undefined) field.setValue(config.defaultValue);
    return field;
  }
}
