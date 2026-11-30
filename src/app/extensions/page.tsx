import type { Metadata } from "next";
import { ExtensionPanel } from "@/components/extensions/extension-panel";
export const metadata: Metadata = { title: "Tiện ích mở rộng" };
export default function Page() { return <ExtensionPanel />; }
