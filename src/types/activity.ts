export type LogLevel = "Info" | "Success" | "Warning" | "Error";
export type LogActivity = (text: string, level?: LogLevel) => void;
export type LogEntry = { id: number; time: Date; text: string; level: LogLevel };
export type FlashProgress = { percent: number; time: Date };
