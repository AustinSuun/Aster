import type { FastifyInstance } from "fastify";
import { projectEvents } from "../events/projector";
import type {
  AsterEvent,
  ChannelKind,
  MessageIntent,
  MessageSource,
  MessageVisibility,
  WakeRequestState,
  WakeStatus
} from "../events/types";
import { WakeService } from "../orchestration/wake-service";

type RouteDeps = {
  readEvents: () => Promise<AsterEvent[]>;
  appendEvent: (event: AsterEvent) => Promise<void>;
  now: () => string;
  ids: {
    message: () => string;
    wake: () => string;
    task: () => string;
  };
};

type MessageBody = {
  content: string;
  task_id?: unknown;
  agent_id?: unknown;
  source?: unknown;
  channel_kind?: unknown;
  target_agent_id?: unknown;
  intent?: unknown;
  visibility?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const hasOwn = <T extends string>(value: Record<string, unknown>, key: T): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

const isMessageBody = (value: unknown): value is MessageBody =>
  isRecord(value) && typeof value.content === "string";

const optionalString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

const messageSource = (value: unknown): MessageSource =>
  oneOf(value, ["user", "agent", "manager"], "user");

const messageVisibility = (value: unknown): MessageVisibility =>
  oneOf(value, ["public", "management"], "public");

const messageIntent = (value: unknown): MessageIntent =>
  oneOf(value, ["chat", "collaborate", "structure_change", "task_update_request"], "chat");

const channelKind = (value: unknown): ChannelKind | undefined =>
  typeof value === "string" && ["dm", "task", "run", "management"].includes(value) ? (value as ChannelKind) : undefined;

const mentionPattern = /@([A-Za-z0-9_-]+)/g;

const parseMentions = (content: string): string[] => {
  const mentions: string[] = [];
  for (const match of content.matchAll(mentionPattern)) {
    const mention = match[1];
    if (mention && !mentions.includes(mention)) {
      mentions.push(mention);
    }
  }
  return mentions;
};

const isValidMessageSource = (value: unknown): value is MessageSource =>
  typeof value === "string" && ["user", "agent", "manager"].includes(value);

const isValidMessageIntent = (value: unknown): value is MessageIntent =>
  typeof value === "string" &&
  ["chat", "collaborate", "structure_change", "task_update_request"].includes(value);

const isValidMessageVisibility = (value: unknown): value is MessageVisibility =>
  typeof value === "string" && ["public", "management"].includes(value);

const isValidChannelKind = (value: unknown): value is ChannelKind =>
  typeof value === "string" && ["dm", "task", "run", "management"].includes(value);

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const wakeStatus = (value: unknown): WakeStatus | undefined =>
  typeof value === "string" &&
  ["requested", "pending_management", "approved", "rejected", "executed", "expired"].includes(value)
    ? (value as WakeStatus)
    : undefined;

const findWakeRequest = async (runId: string, wakeId: string, deps: RouteDeps): Promise<WakeRequestState | undefined> => {
  const state = projectEvents(await deps.readEvents());
  const wake = state.wakeRequests[wakeId];
  return wake?.run_id === runId ? wake : undefined;
};

const existingWakeTaskUpdateId = (events: AsterEvent[], runId: string, wakeId: string): string | undefined =>
  events.find(
    (event) => event.type === "task.proposed" && event.run_id === runId && event.payload.source_wake_id === wakeId
  )?.task_id;

const isPendingManagementWake = (wake: WakeRequestState): boolean =>
  wake.route === "management" && wake.status === "pending_management";

const knownAgentIdsForRun = (state: ReturnType<typeof projectEvents>, runId: string): Set<string> =>
  new Set(
    Object.values(state.agents)
      .filter((agent) => agent.run_id === runId)
      .map((agent) => agent.id)
  );

const isManagerAgentForRun = (state: ReturnType<typeof projectEvents>, runId: string, agentId: string): boolean =>
  Object.values(state.agents).some(
    (agent) => agent.run_id === runId && agent.id === agentId && agent.role === "manager"
  );

export async function registerRoutes(app: FastifyInstance, deps: RouteDeps): Promise<void> {
  const wakeService = new WakeService({
    appendEvent: deps.appendEvent,
    now: deps.now,
    ids: {
      message: deps.ids.message,
      wake: deps.ids.wake
    }
  });
  const wakeMutationQueue = new Map<string, Promise<unknown>>();

  const serializeWakeMutation = async <T>(wakeId: string, operation: () => Promise<T>): Promise<T> => {
    const previous = wakeMutationQueue.get(wakeId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(operation);
    wakeMutationQueue.set(wakeId, next);

    try {
      return await next;
    } finally {
      if (wakeMutationQueue.get(wakeId) === next) {
        wakeMutationQueue.delete(wakeId);
      }
    }
  };

  app.get("/api/state", async () => projectEvents(await deps.readEvents()));

  app.get<{
    Params: { runId: string };
  }>("/api/runs/:runId/channels", async (request) => {
    const state = projectEvents(await deps.readEvents());
    return Object.values(state.threads)
      .filter((thread) => thread.run_id === request.params.runId)
      .map((thread) => ({
        id: thread.id,
        run_id: thread.run_id,
        task_id: thread.task_id,
        channel_kind: thread.channel_kind,
        visibility: thread.visibility,
        message_count: thread.message_ids.length,
        updated_at: thread.updated_at
      }));
  });

  app.get<{
    Params: { runId: string };
    Querystring: { thread_id?: string };
  }>("/api/runs/:runId/messages", async (request) => {
    const state = projectEvents(await deps.readEvents());
    return Object.values(state.messages).filter(
      (message) =>
        message.run_id === request.params.runId &&
        (!request.query.thread_id || message.thread_id === request.query.thread_id)
    );
  });

  app.get<{
    Params: { runId: string };
    Querystring: { status?: string };
  }>("/api/runs/:runId/wake-requests", async (request, reply) => {
    if (request.query.status !== undefined && wakeStatus(request.query.status) === undefined) {
      reply.code(400);
      return {
        error: "status must be one of requested, pending_management, approved, rejected, executed, expired"
      };
    }

    const state = projectEvents(await deps.readEvents());
    const status = wakeStatus(request.query.status);
    return Object.values(state.wakeRequests)
      .filter((wake) => wake.run_id === request.params.runId && (!status || wake.status === status))
      .sort((left, right) => left.updated_at.localeCompare(right.updated_at));
  });

  app.post<{
    Params: { runId: string };
    Body: unknown;
  }>("/api/runs/:runId/messages", async (request, reply) => {
    if (!isMessageBody(request.body)) {
      reply.code(400);
      return { error: "content must be a string" };
    }
    if (hasOwn(request.body, "source") && !isValidMessageSource(request.body.source)) {
      reply.code(400);
      return { error: "source must be one of user, agent, manager" };
    }
    if (hasOwn(request.body, "intent") && !isValidMessageIntent(request.body.intent)) {
      reply.code(400);
      return { error: "intent must be one of chat, collaborate, structure_change, task_update_request" };
    }
    if (hasOwn(request.body, "visibility") && !isValidMessageVisibility(request.body.visibility)) {
      reply.code(400);
      return { error: "visibility must be one of public, management" };
    }
    if (hasOwn(request.body, "channel_kind") && !isValidChannelKind(request.body.channel_kind)) {
      reply.code(400);
      return { error: "channel_kind must be one of dm, task, run, management" };
    }
    if (request.body.channel_kind === "dm" && optionalString(request.body.target_agent_id) === undefined) {
      reply.code(400);
      return { error: "target_agent_id is required for dm messages" };
    }
    if (request.body.channel_kind === "task" && optionalString(request.body.task_id) === undefined) {
      reply.code(400);
      return { error: "task_id is required for task messages" };
    }

    const state = projectEvents(await deps.readEvents());
    const knownAgentIds = knownAgentIdsForRun(state, request.params.runId);
    const source = messageSource(request.body.source);
    const agentId = optionalString(request.body.agent_id);
    const taskId = optionalString(request.body.task_id);
    const targetAgentId = optionalString(request.body.target_agent_id);
    const mentions = parseMentions(request.body.content);
    const explicitChannelKind = channelKind(request.body.channel_kind);
    const visibility = messageVisibility(request.body.visibility);

    if (taskId !== undefined && state.tasks[taskId]?.run_id !== request.params.runId) {
      reply.code(400);
      return { error: "task_id must reference a task in the run" };
    }
    if (source === "agent" && agentId === undefined) {
      reply.code(400);
      return { error: "agent_id is required when source is agent" };
    }
    if (source === "manager" && agentId === undefined) {
      reply.code(400);
      return { error: "agent_id is required when source is manager" };
    }
    if (source === "user" && agentId !== undefined) {
      reply.code(400);
      return { error: "agent_id is not allowed when source is user" };
    }
    if (agentId && !knownAgentIds.has(agentId)) {
      reply.code(400);
      return { error: "agent_id must reference an agent in the run" };
    }
    if (source === "manager" && agentId && !isManagerAgentForRun(state, request.params.runId, agentId)) {
      reply.code(400);
      return { error: "agent_id must reference a manager agent in the run" };
    }
    if (targetAgentId && !knownAgentIds.has(targetAgentId)) {
      reply.code(400);
      return { error: "target_agent_id must reference an agent in the run" };
    }
    if (visibility === "management" && explicitChannelKind !== undefined && explicitChannelKind !== "management") {
      reply.code(400);
      return { error: "management visibility requires channel_kind management" };
    }
    if (explicitChannelKind === "management" && visibility !== "management") {
      reply.code(400);
      return { error: "management channel_kind requires management visibility" };
    }
    if (mentions.some((mention) => !knownAgentIds.has(mention))) {
      reply.code(400);
      return { error: "mentioned agents must exist in the run" };
    }
    if (request.body.channel_kind === "dm" && mentions.length > 1) {
      reply.code(400);
      return { error: "dm messages may mention at most one agent" };
    }
    if (
      request.body.channel_kind === "dm" &&
      targetAgentId &&
      mentions.length > 0 &&
      mentions[0] !== targetAgentId
    ) {
      reply.code(400);
      return { error: "target_agent_id must match the first @mention for dm messages" };
    }

    const runningAgentIds = Object.values(state.agents)
      .filter((agent) => agent.run_id === request.params.runId && agent.status === "running")
      .map((agent) => agent.id);

    const result = await wakeService.postMessage({
      runId: request.params.runId,
      taskId,
      agentId,
      content: request.body.content,
      source,
      channelKind: explicitChannelKind,
      targetAgentId,
      runningAgentIds,
      intent: messageIntent(request.body.intent),
      visibility
    });

    return { message_id: result.messageId, wake_ids: result.wakeIds };
  });

  app.post<{
    Params: { runId: string; wakeId: string };
    Body: unknown;
  }>("/api/runs/:runId/wake-requests/:wakeId/approve", async (request, reply) => {
    const body = isRecord(request.body) ? request.body : {};
    return serializeWakeMutation(request.params.wakeId, async () => {
      const state = projectEvents(await deps.readEvents());
      const wake = state.wakeRequests[request.params.wakeId];
      const approverAgentId = optionalString(body.approver_agent_id);
      if (approverAgentId && !knownAgentIdsForRun(state, request.params.runId).has(approverAgentId)) {
        reply.code(400);
        return { error: "approver_agent_id must reference an agent in the run" };
      }
      if (approverAgentId && !isManagerAgentForRun(state, request.params.runId, approverAgentId)) {
        reply.code(400);
        return { error: "approver_agent_id must reference a manager agent in the run" };
      }
      if (!wake || wake.run_id !== request.params.runId) {
        reply.code(404);
        return { error: "wake request not found" };
      }
      if (!isPendingManagementWake(wake)) {
        reply.code(409);
        return { error: "wake request is not pending management approval" };
      }

      await wakeService.approveWake({
        runId: request.params.runId,
        taskId: wake.task_id,
        wakeId: wake.id,
        sourceMessageId: wake.source_message_id,
        sourceChannelKind: wake.source_channel_kind,
        sourceAgentId: wake.source_agent_id,
        targetAgentId: wake.target_agent_id,
        intent: wake.intent,
        approverAgentId
      });

      return { ok: true };
    });
  });

  app.post<{
    Params: { runId: string; wakeId: string };
    Body: unknown;
  }>("/api/runs/:runId/wake-requests/:wakeId/reject", async (request, reply) => {
    const body = isRecord(request.body) ? request.body : {};
    return serializeWakeMutation(request.params.wakeId, async () => {
      const wake = await findWakeRequest(request.params.runId, request.params.wakeId, deps);
      if (!wake) {
        reply.code(404);
        return { error: "wake request not found" };
      }
      if (!isPendingManagementWake(wake)) {
        reply.code(409);
        return { error: "wake request is not pending management approval" };
      }

      await wakeService.rejectWake({
        runId: request.params.runId,
        taskId: wake.task_id,
        wakeId: wake.id,
        sourceMessageId: wake.source_message_id,
        sourceChannelKind: wake.source_channel_kind,
        sourceAgentId: wake.source_agent_id,
        targetAgentId: wake.target_agent_id,
        intent: wake.intent,
        rejectReason: optionalString(body.reject_reason) ?? "management rejected wake request"
      });

      return { ok: true };
    });
  });

  app.post<{
    Params: { runId: string; wakeId: string };
    Body: unknown;
  }>("/api/runs/:runId/wake-requests/:wakeId/convert-task-update", async (request, reply) => {
    const body = isRecord(request.body) ? request.body : {};
    if (typeof body.title !== "string") {
      reply.code(400);
      return { error: "title must be a string" };
    }
    return serializeWakeMutation(request.params.wakeId, async () => {
      const events = await deps.readEvents();
      const state = projectEvents(events);
      const wake = state.wakeRequests[request.params.wakeId];
      const approverAgentId = optionalString(body.approver_agent_id);
      if (approverAgentId && !knownAgentIdsForRun(state, request.params.runId).has(approverAgentId)) {
        reply.code(400);
        return { error: "approver_agent_id must reference an agent in the run" };
      }
      if (approverAgentId && !isManagerAgentForRun(state, request.params.runId, approverAgentId)) {
        reply.code(400);
        return { error: "approver_agent_id must reference a manager agent in the run" };
      }
      if (!wake || wake.run_id !== request.params.runId) {
        reply.code(404);
        return { error: "wake request not found" };
      }
      if (wake.route !== "management") {
        reply.code(409);
        return { error: "wake request is not pending management approval" };
      }
      if (wake.intent !== "task_update_request") {
        reply.code(409);
        return { error: "wake request cannot be converted to a task update" };
      }
      const existingTaskId = existingWakeTaskUpdateId(events, request.params.runId, wake.id);
      if (existingTaskId) {
        return { ok: true, task_id: existingTaskId };
      }
      if (wake.status !== "pending_management" && wake.status !== "approved") {
        reply.code(409);
        return { error: "wake request is not pending management approval" };
      }

      if (wake.status === "pending_management") {
        await wakeService.approveWake({
          runId: request.params.runId,
          taskId: wake.task_id,
          wakeId: wake.id,
          sourceMessageId: wake.source_message_id,
          sourceChannelKind: wake.source_channel_kind,
          sourceAgentId: wake.source_agent_id,
          targetAgentId: wake.target_agent_id,
          intent: wake.intent,
          approverAgentId
        });
      }

      const taskId = deps.ids.task();
      await deps.appendEvent({
        ts: deps.now(),
        type: "task.proposed",
        run_id: request.params.runId,
        task_id: taskId,
        payload: {
          title: body.title,
          owner_paths: stringArray(body.owner_paths),
          validation_commands: stringArray(body.validation_commands),
          source_wake_id: wake.id,
          source_message_id: wake.source_message_id
        }
      });

      return { ok: true, task_id: taskId };
    });
  });
}
