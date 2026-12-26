export const iotDevicesPath = "/iot/devices";
export const iotDashboardsPath = "/iot/dashboards";

export const iotDeviceSections = [
  { id: "overview", label: "Chi tiết thiết bị", suffix: "" },
  { id: "datastreams", label: "Datastream", suffix: "/datastreams" },
  { id: "history", label: "Lịch sử dữ liệu", suffix: "/history" },
  { id: "commands", label: "Nhật ký lệnh", suffix: "/commands" },
] as const;

export type IoTDeviceSection = (typeof iotDeviceSections)[number]["id"];

export function iotDeviceHref(id: string, suffix = "") {
  return `${iotDevicesPath}/${encodeURIComponent(id)}${suffix}`;
}

export function iotDashboardHref(id: string, mode: "view" | "edit" = "view") {
  return `${iotDashboardsPath}/${encodeURIComponent(id)}${mode === "edit" ? "/edit" : ""}`;
}

export function iotProjectHref(projectId: string, edit = false) {
  return `/iot/projects/${encodeURIComponent(projectId)}${edit ? "?edit=1" : ""}`;
}
