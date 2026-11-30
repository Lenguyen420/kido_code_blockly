import type { Metadata } from "next";
import { ProjectList } from "@/components/projects/project-list";

export const metadata: Metadata = { title: "Dự án" };

export default function Page() {
  return <ProjectList />;
}
