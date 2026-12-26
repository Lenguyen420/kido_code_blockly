import { describe, expect, it } from "vitest";
import { dashboardSchema, maxWidgetHeight, saveWidgetPositions, widgetChannelDefault } from "@/core/iot/dashboard";
import type { Dashboard, Widget } from "@/types/studio";

const box = { x: 0, y: 0, w: 4, h: 3 };
const widget = (id: string): Widget => ({
  id, deviceId: "board-one", channelId: "V0", type: "value", config: { title: id }, layout: box,
});

describe("Dashboard Builder", () => {
  it("applies drag and resize without restoring deleted widgets or losing other positions", () => {
    const newPosition = { ...box, y: 4 };
    const current: Dashboard = {
      id: "dashboard", name: "Dashboard", deviceId: "board-one", widgets: [widget("moved"), widget("added")],
      layouts: { lg: { moved: box }, md: { moved: box, added: newPosition } },
    };
    const moved = { x: 3, y: 2, w: 5, h: 6 };
    const next = saveWidgetPositions(current, "md", { moved, deleted: box });
    expect(next.layouts).toEqual({ lg: { moved: box }, md: { moved, added: newPosition } });
    expect(next.widgets).toEqual(current.widgets);
  });

  it("keeps the resize height limit aligned with the saved layout schema", () => {
    const dashboard: Dashboard = {
      id: "dashboard", name: "Dashboard", deviceId: "board-one", widgets: [widget("tile")], layouts: {},
    };
    const saveHeight = (h: number) => dashboardSchema.safeParse(saveWidgetPositions(dashboard, "sm", { tile: { ...box, h } }));
    expect(saveHeight(maxWidgetHeight).success).toBe(true);
    expect(saveHeight(maxWidgetHeight + 1).success).toBe(false);
  });

  it("requires an explicit Virtual Pin selection after changing devices even if both have V0", () => {
    const existing = widget("tile");
    expect(widgetChannelDefault("board-one", [{ id: "V0" }], existing)).toBe("V0");
    expect(widgetChannelDefault("board-two", [{ id: "V0" }], existing)).toBe("");
    expect(widgetChannelDefault("board-one", [{ id: "V1" }], existing)).toBe("");
  });
});
