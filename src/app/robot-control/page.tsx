import type { Metadata } from "next";
import { RobotPanel } from "@/components/robot/robot-panel";
export const metadata: Metadata = { title: "Điều khiển robot" };
export default function Page() { return <RobotPanel />; }
