import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { z } from "zod";
import { boardIds } from "@/core/boards/profiles";
import type { JsonObject, JsonValue } from "@/types/studio";

export const textLanguages = ["javascript", "python", "cpp"] as const;
export const languages = ["blocks", ...textLanguages] as const;
export const codeSchema = z.object({
  javascript: z.string().max(250_000).optional(),
  python: z.string().max(250_000).optional(),
  cpp: z.string().max(250_000).optional(),
}).strict();

const jsonValue: z.ZodType<JsonValue> = z.lazy(() => z.union([
  z.null(), z.boolean(), z.number(), z.string(), z.array(jsonValue), jsonObject,
]));
export const jsonObject: z.ZodType<JsonObject> = z.lazy(() => z.record(z.string().refine(
  (key) => !["__proto__", "constructor", "prototype"].includes(key),
), jsonValue));
export const projectSchema = z.object({
  id: z.uuid(), name: z.string().trim().min(1).max(100), description: z.string().max(1000),
  boardId: z.enum(boardIds), language: z.enum(languages), workspace: jsonObject.refine(isSupportedWorkspace, "Workspace Blockly không hợp lệ."), schemaVersion: z.literal(1),
  generatedCode: codeSchema, editedCode: codeSchema, components: z.array(jsonObject).max(100),
  deviceId: z.string().max(100).optional(),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
}).strict();

export function parseLocalJson(text: string, byteLimit: number): unknown {
  if (new TextEncoder().encode(text).length > byteLimit) throw new Error("Tệp vượt quá dung lượng cho phép.");
  try {
    const result: unknown = JSON.parse(text);
    const pending: { value: unknown; depth: number }[] = [{ value: result, depth: 0 }];
    while (pending.length) {
      const item = pending.pop()!;
      if (item.depth > 80) throw new Error("Dữ liệu lồng quá sâu.");
      if (item.value && typeof item.value === "object") {
        for (const value of Object.values(item.value)) pending.push({ value, depth: item.depth + 1 });
      }
    }
    return result;
  } catch {
    throw new Error("Tệp JSON không hợp lệ hoặc có cấu trúc quá sâu.");
  }
}
