import * as Blockly from "blockly";
import { ichiWifiIssue } from "@/core/connection/ichi-provisioning";

export type IchiWifi = { ssid: string; password: string };
export type IchiWifiStore = { current: IchiWifi | undefined };
const stores = new WeakMap<Blockly.Workspace, IchiWifiStore>();

export function bindIchiWifi(workspace: Blockly.Workspace, store: IchiWifiStore) {
  stores.set(workspace, store);
}

export class IchiWifiField extends Blockly.Field<string> {
  override SERIALIZABLE = false;
  override EDITABLE = true;

  constructor() { super("SSID / mật khẩu"); }

  static fromJson() { return new IchiWifiField(); }

  override isSerializable() { return false; }

  override dispose() {
    Blockly.DropDownDiv.hideIfOwner(this, true);
    super.dispose();
  }

  protected override getText_() {
    const workspace = this.getSourceBlock()?.workspace;
    return workspace && stores.get(workspace)?.current ? "Wi-Fi đã nhập" : "SSID / mật khẩu";
  }

  protected override showEditor_() {
    const workspace = this.getSourceBlock()?.workspace;
    const store = workspace && stores.get(workspace);
    if (!store) return;
    Blockly.DropDownDiv.hideWithoutAnimation();
    const form = document.createElement("form");
    form.className = "grid gap-2 rounded bg-card p-3 text-sm text-foreground";
    form.autocomplete = "off";
    const input = (label: string, type: string, value: string) => {
      const wrapper = document.createElement("label");
      wrapper.className = "grid gap-1";
      wrapper.textContent = label;
      const field = document.createElement("input");
      field.className = "rounded border border-border bg-background p-2";
      field.type = type;
      field.value = value;
      field.autocomplete = type === "password" ? "new-password" : "off";
      wrapper.append(field);
      form.append(wrapper);
      return field;
    };
    const ssid = input("Wi-Fi SSID", "text", store.current?.ssid ?? "");
    const password = input("Mật khẩu Wi-Fi", "password", store.current?.password ?? "");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.textContent = "Hiện mật khẩu";
    toggle.addEventListener("click", () => {
      const show = password.type === "password";
      password.type = show ? "text" : "password";
      toggle.textContent = show ? "Ẩn mật khẩu" : "Hiện mật khẩu";
    });
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "rounded bg-primary px-3 py-2 text-primary-foreground";
    save.textContent = "Lưu Wi-Fi cho lần nạp";
    const feedback = document.createElement("p");
    feedback.setAttribute("role", "alert");
    feedback.className = "max-w-64 text-red-700 dark:text-red-300";
    form.append(toggle, feedback, save);
    form.addEventListener("input", () => {
      feedback.textContent = "";
      ssid.removeAttribute("aria-invalid");
      password.removeAttribute("aria-invalid");
    });
    form.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") Blockly.DropDownDiv.hideWithoutAnimation();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const issue = (ssid.value || password.value) ? ichiWifiIssue(ssid.value, password.value) : undefined;
      if (issue) {
        feedback.textContent = issue.message;
        const field = issue.field === "ssid" ? ssid : password;
        field.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
      store.current = ssid.value ? { ssid: ssid.value, password: password.value } : undefined;
      Blockly.DropDownDiv.hideWithoutAnimation();
      workspace?.getAllBlocks(false).forEach((block) => block.getField("WIFI")?.forceRerender());
    });
    Blockly.DropDownDiv.getContentDiv().append(form);
    Blockly.DropDownDiv.showPositionedByField(this, () => { ssid.value = password.value = ""; });
    ssid.focus();
  }
}
