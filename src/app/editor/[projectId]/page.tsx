import type { Metadata } from "next";
import { EditorRoute } from "@/components/editor/editor-route";
import { ichiMqttEndpoint } from "@/core/connection/ichi-provisioning";

export const metadata: Metadata = { title: "Trình lập trình" };

export default async function EditorPage({ params }: { params: Promise<{ projectId: string }> }) {
  const mqttEndpoint = ichiMqttEndpoint(process.env.ICHI_IOT_DEVICE_MQTT_ENDPOINT ?? "")?.endpoint;
  return <EditorRoute id={(await params).projectId} iotEnabled={Boolean(process.env.ICHI_IOT_BACKEND_URL)} mqttEndpoint={mqttEndpoint} />;
}
