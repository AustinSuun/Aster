import { join } from "node:path";
import Fastify from "fastify";
import { nanoid } from "nanoid";
import { JsonlEventLog } from "./events/event-log";
import { registerRoutes } from "./http/routes";

const server = Fastify({ logger: true });
const dataDir = process.env.ASTER_DATA_DIR ?? join(process.cwd(), ".aster");
const eventLog = new JsonlEventLog(join(dataDir, "events.jsonl"));

server.get("/health", async () => ({ ok: true }));

await registerRoutes(server, {
  readEvents: () => eventLog.readAll(),
  appendEvent: (event) => eventLog.append(event),
  now: () => new Date().toISOString(),
  ids: {
    message: () => `msg_${nanoid(10)}`,
    wake: () => `wake_${nanoid(10)}`,
    task: () => `task_${nanoid(10)}`
  }
});

const port = Number(process.env.PORT ?? 4317);
const host = process.env.HOST ?? "127.0.0.1";

await server.listen({ host, port });
