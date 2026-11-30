import type { PendingRoute } from "@/core/navigation/routes";

export const studioPreview = [
  {
    route: "templates",
    description: "Bắt đầu với các ý tưởng thực hành từ đèn LED đến trạm thời tiết.",
    tone: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
  },
  {
    route: "boards",
    description: "Khám phá hai dòng bo mạch ảo ESP32 DevKit V1 và ESP32-S3.",
    tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
  {
    route: "simulator",
    description: "Tìm hiểu cách chạy và kiểm tra chương trình trên bo mạch ảo.",
    tone: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
  },
] as const satisfies ReadonlyArray<{ route: PendingRoute; description: string; tone: string }>;
