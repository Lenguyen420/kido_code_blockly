import {
  Blocks, Bot, CircuitBoard, CodeXml, FolderOpen, House, LayoutDashboard,
  PanelsTopLeft, Radio, Settings, Workflow,
} from "lucide-react";

export const studioRoutes = {
  home: { href: "/", label: "Tổng quan", icon: House },
  projects: { href: "/projects", label: "Dự án", icon: FolderOpen, description: "Tạo và quản lý dự án lập trình lưu trên trình duyệt.", task: "T02" },
  templates: { href: "/templates", label: "Mẫu dự án", icon: PanelsTopLeft, description: "Khám phá các mẫu thực hành STEM, Robotics và IoT.", task: "T02" },
  boards: { href: "/boards", label: "Bo mạch", icon: CircuitBoard, description: "Khám phá cấu hình mô phỏng của ESP32 DevKit V1 và ESP32-S3.", task: "T02" },
  editor: { href: "/editor", label: "Trình lập trình", icon: CodeXml, description: "Lập trình với khối lệnh, JavaScript, Python hoặc C++.", task: "T03" },
  simulator: { href: "/simulator", label: "Mô phỏng", icon: Workflow, description: "Chạy chương trình và kiểm tra tín hiệu trên bo mạch ảo.", task: "T04" },
  devices: { href: "/devices", label: "Thiết bị", icon: Radio, description: "Quản lý thiết bị mẫu, trạng thái kết nối và các kênh dữ liệu.", task: "T05" },
  iot: { href: "/iot", label: "Bảng điều khiển IoT", icon: LayoutDashboard, description: "Thiết kế bảng điều khiển và theo dõi dữ liệu mô phỏng.", task: "T06" },
  robot: { href: "/robot-control", label: "Điều khiển robot", icon: Bot, description: "Thử điều hướng và thay đổi tốc độ của robot mô phỏng.", task: "T07" },
  extensions: { href: "/extensions", label: "Tiện ích mở rộng", icon: Blocks, description: "Bật các nhóm khối lệnh có sẵn trong Studio.", task: "T07" },
  settings: { href: "/settings", label: "Cài đặt", icon: Settings },
} as const;

export const sidebarGroups = [
  { label: "Không gian làm việc", routes: ["home", "projects", "templates", "boards", "simulator"] },
  { label: "Robotics và IoT", routes: ["devices", "iot", "robot"] },
  { label: "Hệ thống", routes: ["extensions", "settings"] },
] as const satisfies ReadonlyArray<{ label: string; routes: ReadonlyArray<keyof typeof studioRoutes> }>;

export type PendingRoute = Exclude<keyof typeof studioRoutes, "home" | "settings">;
