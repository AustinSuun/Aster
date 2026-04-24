import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { AsterEvent } from "./types";

export class JsonlEventLog {
  private appendQueue = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async append(event: AsterEvent): Promise<void> {
    const writeEvent = async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      await writeFile(this.filePath, `${JSON.stringify(event)}\n`, { flag: "a" });
    };

    const result = this.appendQueue.then(writeEvent, writeEvent);
    this.appendQueue = result.catch(() => undefined);
    return result;
  }

  async readAll(): Promise<AsterEvent[]> {
    let content = "";
    try {
      content = await readFile(this.filePath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }

    return content
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line, index) => {
        try {
          return JSON.parse(line) as AsterEvent;
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          throw new Error(`${this.filePath} line ${index + 1}: ${detail}`);
        }
      });
  }
}
