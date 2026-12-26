import type { ComponentProps } from "react";
import { virtualPinOptions } from "@/core/iot/virtual-pins";
import type { Channel } from "@/types/studio";

export function VirtualPinSelect({ channels, real, allLabel, ...props }: ComponentProps<"select"> & {
  channels: readonly Pick<Channel, "id" | "name">[];
  real: boolean;
  allLabel?: string;
}) {
  const options = real ? virtualPinOptions(channels) : channels.map(({ id, name }) => ({ value: id, label: name }));
  return <select {...props}>
    <option value="" disabled={!allLabel}>{allLabel ?? (options.length ? "Chọn kênh" : "Không có kênh tương thích")}</option>
    {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
  </select>;
}
