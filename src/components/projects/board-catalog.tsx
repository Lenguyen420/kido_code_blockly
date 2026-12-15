"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { CircuitBoard } from "lucide-react";
import { Feedback, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/layout/loading-state";
import { editorHref } from "@/core/navigation/routes";
import { useLocalQuery } from "@/hooks/use-local-query";
import { listBoards } from "@/services/studio-catalog";

import { createProject } from "@/services/project-repository";
import type { BoardId } from "@/types/studio";
import { ProjectForm } from "./project-form";

export function BoardCatalog() {
  const [selected, setSelected] = useState<BoardId>();
  const router = useRouter();
  const boards = useLocalQuery(listBoards);
  return <div className="space-y-5">
    <PageTitle title="Bo mạch" description="Chọn bo mạch cho dự án mô phỏng hoặc kết nối thiết bị qua USB hay Bluetooth BLE."/>
    <Feedback message={boards.error} error />
    {!boards.value && !boards.error && <LoadingState />}
    <div className="grid gap-4 md:grid-cols-2">{boards.value?.map((board) => {
      const { id } = board;
      return <article key={id} className={panelClass}>
        {board.hardware?.image
          ? <Image src={board.hardware.image} unoptimized width={420} height={240} alt={board.label} className="mb-3 h-36 w-full object-contain" />
          : <CircuitBoard aria-hidden className="mb-3 text-primary" size={34}/>}
        <h2 className="text-xl font-bold">{board.label}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{board.hardware ? board.hardware.firmware + " · " + board.hardware.transport : "Mô phỏng · USB · Bluetooth (PING/PONG)"}</p>
        {board.hardware && <p className="mt-2 text-sm">{board.hardware.capabilities.join(" · ")}</p>}
        <dl className="my-4 space-y-2 text-sm">{board.pins.map((pin) =>
          <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-3" key={pin.id}>
            <dt className="font-mono font-semibold">{pin.id}</dt><dd>{board.demoMapping[pin.id]} · {pin.capabilities.join(", ")}</dd>
          </div>)}</dl>
        {selected === id ? <ProjectForm board={id} onCancel={() => setSelected(undefined)} onSave={async (name, boardId, description) => {
          const project = await createProject(name, boardId, description);
          router.push(editorHref(project.id, "boards"));
        }}/> : <Button onClick={() => setSelected(id)}>Tạo dự án với bo mạch này</Button>}
      </article>;
    })}</div>
  </div>;
}
