import { ProjectIoTLink } from "@/components/iot/project-iot-link";

export const metadata = { title: "Liên kết dự án Ichi IoT" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<{ edit?: string | string[] }>;
}) {
  const { projectId } = await params;
  const { edit } = await searchParams;
  return <ProjectIoTLink key={projectId} projectId={projectId} edit={edit === "1"} />;
}
