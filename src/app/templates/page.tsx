import type { Metadata } from "next";
import { TemplateCatalog } from "@/components/projects/template-catalog";

export const metadata: Metadata = { title: "Mẫu dự án" };

export default function Page() {
  return <TemplateCatalog />;
}
