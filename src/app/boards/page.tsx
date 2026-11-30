import type { Metadata } from "next";
import { BoardCatalog } from "@/components/projects/board-catalog";

export const metadata: Metadata = { title: "Bo mạch" };

export default function Page() {
  return <BoardCatalog />;
}
