import type { ComponentProps } from "react";
import type { Device } from "@/types/studio";

export function DeviceSelect({ devices, ...props }: ComponentProps<"select"> & {
  devices: readonly Pick<Device, "id" | "name">[];
}) {
  const selected = props.value ?? props.defaultValue ?? "";
  const missing = typeof selected === "string" && selected !== "" && !devices.some(({ id }) => id === selected);

  return <select {...props}>
    <option value={missing ? selected : ""} disabled>Chọn thiết bị</option>
    {devices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
  </select>;
}
