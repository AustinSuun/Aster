import type { FastifyInstance } from "fastify";
import { projectEvents } from "../events/projector";
import type { AsterEvent } from "../events/types";

type RouteDeps = {
  readEvents: () => Promise<AsterEvent[]>;
  appendEvent: (event: AsterEvent) => Promise<void>;
  now: () => string;
};

type MessageBody = {
  content: string;
  task_id?: unknown;
  agent_id?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isMessageBody = (value: unknown): value is MessageBody =>
  isRecord(value) && typeof value.content === "string";

const optionalString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

export async function registerRoutes(app: FastifyInstance, deps: RouteDeps): Promise<void> {
  app.get("/api/state", async () => projectEvents(await deps.readEvents()));

  app.post<{
    Params: { runId: string };
    Body: unknown;
  }>("/api/runs/:runId/messages", async (request, reply) => {
    if (!isMessageBody(request.body)) {
      reply.code(400);
      return { error: "content must be a string" };
    }

    await deps.appendEvent({
      ts: deps.now(),
      type: "message.appended",
      run_id: request.params.runId,
      task_id: optionalString(request.body.task_id),
      agent_id: optionalString(request.body.agent_id),
      payload: { content: request.body.content, source: "user" }
    });

    return { ok: true };
  });
}
