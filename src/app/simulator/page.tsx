import type { Metadata } from "next";
import { Sandbox } from "@/components/simulator/sandbox";

export const metadata: Metadata = { title: "Mô phỏng" };

export default function Page() { return <Sandbox />; }
