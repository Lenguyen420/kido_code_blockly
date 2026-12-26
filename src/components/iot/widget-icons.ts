import { ChartLine, Gauge, Hash, Lightbulb, MousePointer, Power, SlidersHorizontal, Terminal, TextCursorInput } from "lucide-react";
import type { Widget } from "@/types/studio";

export const widgetIcons = {
  switch: Power,
  button: MousePointer,
  slider: SlidersHorizontal,
  gauge: Gauge,
  value: Hash,
  "line-chart": ChartLine,
  led: Lightbulb,
  terminal: Terminal,
  "text-input": TextCursorInput,
} satisfies Record<Widget["type"], typeof Gauge>;
