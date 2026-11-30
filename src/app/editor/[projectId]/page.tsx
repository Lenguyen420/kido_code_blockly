import type { Metadata } from "next";
import { EditorRoute } from "@/components/editor/editor-route";

export const metadata: Metadata = { title: "Trình lập trình" };

export default async function EditorPage({ params }: { params: Promise<{ projectId: string }> }) {
  return <EditorRoute id={(await params).projectId} />;
}
