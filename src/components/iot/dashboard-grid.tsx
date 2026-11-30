"use client";

import { Responsive } from "react-grid-layout/legacy";
import { useContainerWidth, type Layout } from "react-grid-layout";
import { GripHorizontal } from "lucide-react";
import type { Dashboard, Widget, WidgetLayout } from "@/types/studio";
import type { KeyboardEvent, ReactNode } from "react";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const breakpoints = { lg: 900, md: 570, sm: 0 };
const cols = { lg: 12, md: 8, sm: 4 };
export type GridBreakpoint = keyof typeof cols;

function toLayout(dashboard: Dashboard, breakpoint: GridBreakpoint) {
  return dashboard.widgets.map((widget, index) => {
    const columns = cols[breakpoint];
    const fallback = breakpoint === "lg" ? widget.layout : { x: (index * 4) % columns, y: Math.floor(index * 4 / columns) * 3, w: 4, h: 3 };
    const saved = dashboard.layouts[breakpoint]?.[widget.id] ?? fallback;
    const width = Math.min(columns, saved.w);
    return { i: widget.id, ...saved, x: Math.min(saved.x, columns - width), w: width, minW: Math.min(3, columns), minH: 3 };
  });
}

export function DashboardGrid({ dashboard, editing, children, onLayout }: {
  dashboard: Dashboard; editing: boolean; children: (widget: Widget) => ReactNode;
  onLayout: (breakpoint: GridBreakpoint, layout: Record<string, WidgetLayout>) => void;
}) {
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const breakpoint = width >= breakpoints.lg ? "lg" : width >= breakpoints.md ? "md" : "sm";
  function commit(layout: Layout) {
    onLayout(breakpoint, Object.fromEntries(layout.map(({ i, x, y, w, h }) => [i, { x, y, w, h }])));
  }
  const layouts = { lg: toLayout(dashboard, "lg"), md: toLayout(dashboard, "md"), sm: toLayout(dashboard, "sm") };

  function adjust(event: KeyboardEvent, id: string) {
    const offsets: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    const [dx, dy] = offset;
    const layout = layouts[breakpoint].map((item) => {
      if (item.i !== id) return item;
      if (event.shiftKey) return { ...item,
        w: Math.min(cols[breakpoint] - item.x, Math.max(item.minW, item.w + dx)),
        h: Math.min(12, Math.max(item.minH, item.h + dy)),
      };
      return { ...item,
        x: Math.min(cols[breakpoint] - item.w, Math.max(0, item.x + dx)), y: Math.min(2400, Math.max(0, item.y + dy)),
      };
    });
    commit(layout);
  }
  return <div className="min-h-30 w-full min-w-0" ref={containerRef}>
    {mounted && width > 0 && <Responsive width={width} layouts={layouts} breakpoint={breakpoint}
      breakpoints={breakpoints} cols={cols} rowHeight={62} margin={[12, 12]} containerPadding={[0, 0]}
      draggableHandle=".widget-drag" isDraggable={editing} isResizable={editing} onDragStop={commit} onResizeStop={commit}>
      {dashboard.widgets.map((widget) => <article key={widget.id} className="overflow-auto rounded-xl border border-border bg-card">
        <div className={(editing ? "widget-drag cursor-grab focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring " : "") + "flex items-center gap-2 border-b border-border px-3 py-2 font-semibold"}
          tabIndex={editing ? 0 : undefined} aria-describedby={editing ? "widget-layout-help" : undefined}
          onKeyDown={editing ? (event) => adjust(event, widget.id) : undefined}>
          {editing && <GripHorizontal aria-hidden className="size-4 shrink-0 text-muted-foreground"/>}<h2 className="break-words text-sm">{String(widget.config.title)}</h2>
        </div>
        {children(widget)}
      </article>)}
    </Responsive>}
  </div>;
}
