import { beforeEach, describe, expect, it, vi } from "vitest";
import { ichiData, IchiError } from "@/services/ichi-api";
import { ichiProjectLinks, type IchiQuickSetup } from "@/services/ichi-repository";

vi.mock("@/services/ichi-api", async (original) => ({
  ...await original<typeof import("@/services/ichi-api")>(), ichiData: vi.fn(),
}));

const setup: IchiQuickSetup = { name: "Trạm", template: "weather", source: { deviceId: "owned" } };
const request = vi.mocked(ichiData);

describe("Ichi Quick Setup client", () => {
  beforeEach(() => request.mockReset());

  it("submits configuration for the project and returns the linked Dashboard", async () => {
    const link = { dashboardId: "weather-dashboard", deviceId: "owned", virtualPin: "V0" };
    request.mockResolvedValue(link);
    await expect(ichiProjectLinks.quickSetup("project-id", setup)).resolves.toEqual(link);
    expect(request).toHaveBeenCalledExactlyOnceWith("/project-links/project-id/quick-setup", "POST", setup);
  });

  it("reports uncertain results without resubmitting and gives a quota-specific error", async () => {
    request.mockRejectedValueOnce(new IchiError(408, "timeout"));
    await expect(ichiProjectLinks.quickSetup("project-id", setup)).rejects.toMatchObject({ status: 408, message: expect.stringContaining("Thử lại") });
    expect(request).toHaveBeenCalledOnce();
    request.mockRejectedValueOnce(new IchiError(409, "Guest device quota reached."));
    await expect(ichiProjectLinks.quickSetup("project-id", setup)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("thiết bị có sẵn") });
  });
});
