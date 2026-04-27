# Agent Chat And Wake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add run-scoped agent chat, explicit wake routing, management approval, and UI visibility for the M4a collaboration slice.

**Architecture:** The backend remains event-sourced: `message.appended` records chat, `wake.*` records routing and decisions, and `projectEvents()` derives readable state. A new `WakeService` owns message normalization, mention parsing, routing, and approval/rejection event emission. The frontend extends the existing Chinese workspace views with a communications-style conversation layout and wake queue summaries backed by the projected state shape.

**Tech Stack:** TypeScript, Node.js, Fastify, Vitest, React, Vite, lucide-react, pnpm workspaces.

---

## File Structure

Modify these files:

```text
apps/server/src/events/types.ts
apps/server/src/events/projector.ts
apps/server/src/index.ts
apps/server/src/http/routes.ts
apps/server/tests/events.test.ts
apps/server/tests/http.test.ts
apps/web/src/api.ts
apps/web/src/views/ConversationView.tsx
apps/web/src/views/OverviewView.tsx
apps/web/src/views/RunView.tsx
apps/web/src/styles.css
apps/web/tests/App.test.tsx
README.md
docs/verification.md
```

Create these files:

```text
apps/server/src/orchestration/wake-service.ts
apps/server/tests/wake-service.test.ts
```

Responsibilities:

- `events/types.ts`: add message, thread, and wake request state types plus `message_id` and `wake_id` event identifiers.
- `events/projector.ts`: project `message.appended` and `wake.*` events into `messages`, `threads`, and `wakeRequests`.
- `orchestration/wake-service.ts`: append normalized message events, parse `@agent` mentions, route wake requests, and emit management decisions.
- `http/routes.ts`: expose message posting, channel listing, message listing, wake listing, wake approval, wake rejection, and task-update conversion endpoints.
- `apps/web/src/api.ts`: extend demo data types with channels, structured messages, and wake requests.
- `ConversationView.tsx`: render channel list, message stream, composer controls, and wake context rail.
- `OverviewView.tsx` and `RunView.tsx`: show pending wake and conversation impact summaries.
- `styles.css`: add responsive communications layout and wake status styling without changing the app shell model.

## Task 1: Event Types And Projection

**Files:**
- Modify: `apps/server/src/events/types.ts`
- Modify: `apps/server/src/events/projector.ts`
- Modify: `apps/server/tests/events.test.ts`

- [ ] **Step 1: Write failing projector coverage**

Add this test to `apps/server/tests/events.test.ts` inside the existing `describe("JsonlEventLog", () => { ... })` block:

```ts
  it("projects messages, threads, and wake requests", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "@worker_a please check the tests",
          source: "agent",
          channel_kind: "task",
          visibility: "public",
          mentions: ["worker_a"],
          intent: "collaborate",
          thread_id: "task:task_1"
        }
      },
      {
        ts: "2026-04-27T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-27T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      }
    ];

    const state = projectEvents(events);

    expect(state.messages["msg_1"]).toMatchObject({
      id: "msg_1",
      run_id: "run_1",
      task_id: "task_1",
      agent_id: "planner",
      content: "@worker_a please check the tests",
      channel_kind: "task",
      visibility: "public",
      mentions: ["worker_a"],
      intent: "collaborate",
      thread_id: "task:task_1"
    });
    expect(state.threads["task:task_1"]).toMatchObject({
      id: "task:task_1",
      run_id: "run_1",
      task_id: "task_1",
      channel_kind: "task",
      message_ids: ["msg_1"]
    });
    expect(state.wakeRequests["wake_1"]).toMatchObject({
      id: "wake_1",
      run_id: "run_1",
      task_id: "task_1",
      source_message_id: "msg_1",
      target_agent_id: "worker_a",
      intent: "collaborate",
      route: "management",
      status: "pending_management"
    });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @aster/server test -- events.test.ts
```

Expected: FAIL with TypeScript errors for missing `message_id`, `wake_id`, `messages`, `threads`, and `wakeRequests`.

- [ ] **Step 3: Extend event and state types**

In `apps/server/src/events/types.ts`, add wake event names to `EventType`, add optional IDs to `AsterEvent`, and add these exported types:

```ts
export type MessageSource = "user" | "agent" | "manager";
export type ChannelKind = "dm" | "task" | "run" | "management";
export type MessageVisibility = "public" | "management";
export type MessageIntent = "chat" | "collaborate" | "structure_change" | "task_update_request";
export type WakeIntent = Exclude<MessageIntent, "chat">;
export type WakeRoute = "auto" | "management";
export type WakeStatus = "requested" | "pending_management" | "approved" | "rejected" | "executed" | "expired";

export type MessageState = {
  id: string;
  run_id: string;
  task_id?: string;
  agent_id?: string;
  content: string;
  source: MessageSource;
  channel_kind: ChannelKind;
  visibility: MessageVisibility;
  mentions: string[];
  intent: MessageIntent;
  thread_id: string;
  created_at: string;
  updated_at: string;
};

export type ThreadState = {
  id: string;
  run_id: string;
  task_id?: string;
  channel_kind: ChannelKind;
  visibility: MessageVisibility;
  message_ids: string[];
  updated_at: string;
};

export type WakeRequestState = {
  id: string;
  run_id: string;
  task_id?: string;
  source_message_id: string;
  source_channel_kind: ChannelKind;
  source_agent_id?: string;
  target_agent_id: string;
  intent: WakeIntent;
  route: WakeRoute;
  reason: string;
  status: WakeStatus;
  approver_agent_id?: string;
  reject_reason?: string;
  execution_mode?: "spawned" | "resumed";
  updated_at: string;
};
```

Update `AsterState` to include:

```ts
  messages: Record<string, MessageState>;
  threads: Record<string, ThreadState>;
  wakeRequests: Record<string, WakeRequestState>;
```

- [ ] **Step 4: Implement projection**

In `apps/server/src/events/projector.ts`, add the new state types to the existing type-only import:

```ts
  ChannelKind,
  MessageIntent,
  MessageSource,
  MessageState,
  MessageVisibility,
  ThreadState,
  WakeIntent,
  WakeRequestState,
  WakeRoute,
  WakeStatus,
```

Initialize the new state records:

```ts
  messages: {},
  threads: {},
  wakeRequests: {}
```

Add enum helpers for message and wake values:

```ts
const channelKind = (value: unknown): ChannelKind =>
  oneOf(value, ["dm", "task", "run", "management"], "run");

const messageSource = (value: unknown): MessageSource =>
  oneOf(value, ["user", "agent", "manager"], "user");

const messageVisibility = (value: unknown): MessageVisibility =>
  oneOf(value, ["public", "management"], "public");

const messageIntent = (value: unknown): MessageIntent =>
  oneOf(value, ["chat", "collaborate", "structure_change", "task_update_request"], "chat");

const wakeIntent = (value: unknown): WakeIntent =>
  oneOf(value, ["collaborate", "structure_change", "task_update_request"], "collaborate");

const wakeRoute = (value: unknown): WakeRoute =>
  oneOf(value, ["auto", "management"], "management");

const wakeStatus = (value: unknown): WakeStatus =>
  oneOf(value, ["requested", "pending_management", "approved", "rejected", "executed", "expired"], "requested");

const wakeExecutionMode = (value: unknown): WakeRequestState["execution_mode"] =>
  typeof value === "string" && ["spawned", "resumed"].includes(value) ? (value as "spawned" | "resumed") : undefined;
```

Add a `message.appended` projection branch:

```ts
    if (event.type === "message.appended" && event.message_id) {
      const threadId = stringValue(event.payload.thread_id, `run:${event.run_id}`);
      const kind = channelKind(event.payload.channel_kind);
      const visibility = messageVisibility(event.payload.visibility);

      state.messages[event.message_id] = {
        id: event.message_id,
        run_id: event.run_id,
        task_id: event.task_id,
        agent_id: event.agent_id,
        content: stringValue(event.payload.content),
        source: messageSource(event.payload.source),
        channel_kind: kind,
        visibility,
        mentions: stringArray(event.payload.mentions),
        intent: messageIntent(event.payload.intent),
        thread_id: threadId,
        created_at: event.ts,
        updated_at: event.ts
      } satisfies MessageState;

      const thread = state.threads[threadId] ?? {
        id: threadId,
        run_id: event.run_id,
        task_id: event.task_id,
        channel_kind: kind,
        visibility,
        message_ids: [],
        updated_at: event.ts
      };
      thread.message_ids = [...thread.message_ids, event.message_id];
      thread.updated_at = event.ts;
      state.threads[threadId] = thread;
    }
```

Add a `wake.*` projection branch:

```ts
    if (event.type.startsWith("wake.") && event.wake_id) {
      const existing = state.wakeRequests[event.wake_id];
      const status =
        event.type === "wake.requested"
          ? "requested"
          : event.type === "wake.routed"
            ? wakeStatus(event.payload.status)
            : event.type === "wake.approved"
              ? "approved"
              : event.type === "wake.rejected"
                ? "rejected"
                : event.type === "wake.executed"
                  ? "executed"
                  : existing?.status ?? "requested";

      const projectedExecutionMode = wakeExecutionMode(event.payload.execution_mode) ?? existing?.execution_mode;

      state.wakeRequests[event.wake_id] = {
        id: event.wake_id,
        run_id: event.run_id,
        task_id: event.task_id ?? existing?.task_id,
        source_message_id: stringValue(event.payload.source_message_id, existing?.source_message_id),
        source_channel_kind: channelKind(event.payload.source_channel_kind ?? existing?.source_channel_kind),
        source_agent_id: optionalString(event.payload.source_agent_id) ?? existing?.source_agent_id,
        target_agent_id: stringValue(event.payload.target_agent_id, existing?.target_agent_id),
        intent: wakeIntent(event.payload.intent ?? existing?.intent),
        route: wakeRoute(event.payload.route ?? existing?.route),
        reason: stringValue(event.payload.reason, existing?.reason),
        status,
        approver_agent_id: optionalString(event.payload.approver_agent_id) ?? existing?.approver_agent_id,
        reject_reason: optionalString(event.payload.reject_reason) ?? existing?.reject_reason,
        execution_mode: projectedExecutionMode,
        updated_at: event.ts
      } satisfies WakeRequestState;
    }
```

Also add:

```ts
const optionalString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
```

- [ ] **Step 5: Run server tests**

Run:

```bash
pnpm --filter @aster/server test -- events.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/server/src/events/types.ts apps/server/src/events/projector.ts apps/server/tests/events.test.ts
git commit -m "feat: project agent messages and wake requests"
```

## Task 2: Wake Service Routing

**Files:**
- Create: `apps/server/src/orchestration/wake-service.ts`
- Create: `apps/server/tests/wake-service.test.ts`

- [ ] **Step 1: Write failing service tests**

Create `apps/server/tests/wake-service.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { AsterEvent } from "../src/events/types";
import { WakeService } from "../src/orchestration/wake-service";

const createService = () => {
  const events: AsterEvent[] = [];
  const service = new WakeService({
    appendEvent: async (event) => {
      events.push(event);
    },
    now: () => `2026-04-27T00:00:0${events.length}.000Z`,
    ids: {
      message: () => `msg_${events.filter((event) => event.type === "message.appended").length + 1}`,
      wake: () => `wake_${events.filter((event) => event.type === "wake.requested").length + 1}`
    }
  });

  return { events, service };
};

describe("WakeService", () => {
  it("posts a run message without wake requests when no agent is mentioned", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      content: "please keep the summary updated",
      source: "user",
      intent: "chat",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        message_id: "msg_1",
        payload: {
          content: "please keep the summary updated",
          source: "user",
          channel_kind: "run",
          visibility: "public",
          mentions: [],
          intent: "chat",
          thread_id: "run:run_1"
        }
      }
    ]);
  });

  it("auto-approves a collaborate DM with an explicit target mention", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a please review the failing test",
      source: "agent",
      channelKind: "dm",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.approved"
    ]);
    expect(events[0]).toMatchObject({
      type: "message.appended",
      message_id: "msg_1",
      agent_id: "planner",
      payload: {
        channel_kind: "dm",
        mentions: ["worker_a"],
        thread_id: "dm:run_1:planner:worker_a"
      }
    });
    expect(events[2]).toMatchObject({
      type: "wake.routed",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        route: "auto",
        status: "approved"
      }
    });
  });

  it("routes task group mentions to pending management", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      taskId: "task_1",
      agentId: "planner",
      content: "@worker_a and @reviewer check ownership boundaries",
      source: "agent",
      intent: "collaborate",
      visibility: "public"
    });

    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.requested",
      "wake.routed"
    ]);
    expect(events[2]).toMatchObject({
      wake_id: "wake_1",
      payload: { target_agent_id: "worker_a", route: "management", status: "pending_management" }
    });
    expect(events[4]).toMatchObject({
      wake_id: "wake_2",
      payload: { target_agent_id: "reviewer", route: "management", status: "pending_management" }
    });
  });

  it("routes structural change messages to management", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      agentId: "worker_a",
      content: "@planner split workspace lifetime from artifact lifetime",
      source: "agent",
      channelKind: "dm",
      intent: "structure_change",
      visibility: "management"
    });

    expect(events[2]).toMatchObject({
      type: "wake.routed",
      payload: {
        target_agent_id: "planner",
        route: "management",
        status: "pending_management"
      }
    });
  });

  it("approves and rejects pending wake requests with explicit events", async () => {
    const { events, service } = createService();

    await service.approveWake({
      runId: "run_1",
      wakeId: "wake_1",
      sourceMessageId: "msg_1",
      sourceChannelKind: "task",
      targetAgentId: "worker_a",
      intent: "collaborate",
      approverAgentId: "manager"
    });
    await service.rejectWake({
      runId: "run_1",
      wakeId: "wake_2",
      sourceMessageId: "msg_2",
      sourceChannelKind: "task",
      targetAgentId: "worker_b",
      intent: "task_update_request",
      rejectReason: "needs clearer file ownership"
    });

    expect(events).toEqual([
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "wake.approved",
        run_id: "run_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager"
        }
      },
      {
        ts: "2026-04-27T00:00:01.000Z",
        type: "wake.rejected",
        run_id: "run_1",
        wake_id: "wake_2",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          target_agent_id: "worker_b",
          intent: "task_update_request",
          route: "management",
          reason: "management rejected wake request",
          reject_reason: "needs clearer file ownership"
        }
      }
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @aster/server test -- wake-service.test.ts
```

Expected: FAIL because `WakeService` does not exist.

- [ ] **Step 3: Implement WakeService**

Create `apps/server/src/orchestration/wake-service.ts`:

```ts
import type { AsterEvent, ChannelKind, MessageIntent, MessageSource, MessageVisibility, WakeIntent } from "../events/types";

export type WakeServiceOptions = {
  appendEvent: (event: AsterEvent) => Promise<void>;
  now: () => string;
  ids: {
    message: () => string;
    wake: () => string;
  };
};

export type PostMessageInput = {
  runId: string;
  taskId?: string;
  agentId?: string;
  content: string;
  source: MessageSource;
  channelKind?: ChannelKind;
  visibility: MessageVisibility;
  intent: MessageIntent;
};

export type WakeDecisionInput = {
  runId: string;
  taskId?: string;
  wakeId: string;
  sourceMessageId: string;
  sourceChannelKind: ChannelKind;
  sourceAgentId?: string;
  targetAgentId: string;
  intent: WakeIntent;
};

export type ApproveWakeInput = WakeDecisionInput & {
  approverAgentId?: string;
};

export type RejectWakeInput = WakeDecisionInput & {
  rejectReason: string;
};

const mentionPattern = /@([A-Za-z0-9_-]+)/g;

const unique = (values: string[]): string[] => Array.from(new Set(values));

const parseMentions = (content: string): string[] =>
  unique(Array.from(content.matchAll(mentionPattern), (match) => match[1]).filter(Boolean));

const deterministicDmThreadId = (runId: string, sender: string, target: string): string => {
  const participants = [sender, target].sort();
  return `dm:${runId}:${participants[0]}:${participants[1]}`;
};

const wakeIntentFromMessage = (intent: MessageIntent): WakeIntent | undefined =>
  intent === "chat" ? undefined : intent;

export class WakeService {
  constructor(private readonly options: WakeServiceOptions) {}

  async postMessage(input: PostMessageInput): Promise<{ messageId: string; wakeIds: string[] }> {
    const mentions = parseMentions(input.content);
    const messageId = this.options.ids.message();
    const channelKind = input.channelKind ?? (input.taskId ? "task" : "run");
    const primaryTarget = mentions[0];
    const threadId =
      channelKind === "dm" && primaryTarget
        ? deterministicDmThreadId(input.runId, input.agentId ?? input.source, primaryTarget)
        : channelKind === "task" && input.taskId
          ? `task:${input.taskId}`
          : channelKind === "management"
            ? input.taskId
              ? `management:${input.taskId}`
              : `management:${input.runId}`
            : `run:${input.runId}`;

    await this.options.appendEvent({
      ts: this.options.now(),
      type: "message.appended",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: input.agentId,
      message_id: messageId,
      payload: {
        content: input.content,
        source: input.source,
        channel_kind: channelKind,
        visibility: input.visibility,
        mentions,
        intent: input.intent,
        thread_id: threadId
      }
    });

    const wakeIntent = wakeIntentFromMessage(input.intent);
    if (!wakeIntent || mentions.length === 0) {
      return { messageId, wakeIds: [] };
    }

    const targets = channelKind === "dm" ? mentions.slice(0, 1) : mentions;
    const wakeIds: string[] = [];
    for (const targetAgentId of targets) {
      const wakeId = this.options.ids.wake();
      wakeIds.push(wakeId);
      const autoRoute = channelKind === "dm" && input.intent === "collaborate";
      const route = autoRoute ? "auto" : "management";
      const status = autoRoute ? "approved" : "pending_management";
      const reason = autoRoute
        ? "direct collaborate mention can wake target"
        : channelKind === "dm"
          ? "direct message requires management approval for this intent"
          : "group mention requires management approval";
      const sharedPayload = {
        source_message_id: messageId,
        source_channel_kind: channelKind,
        source_agent_id: input.agentId,
        target_agent_id: targetAgentId,
        intent: wakeIntent,
        route,
        reason
      };

      await this.options.appendEvent({
        ts: this.options.now(),
        type: "wake.requested",
        run_id: input.runId,
        task_id: input.taskId,
        wake_id: wakeId,
        payload: sharedPayload
      });
      await this.options.appendEvent({
        ts: this.options.now(),
        type: "wake.routed",
        run_id: input.runId,
        task_id: input.taskId,
        wake_id: wakeId,
        payload: { ...sharedPayload, status }
      });
      if (autoRoute) {
        await this.options.appendEvent({
          ts: this.options.now(),
          type: "wake.approved",
          run_id: input.runId,
          task_id: input.taskId,
          wake_id: wakeId,
          payload: sharedPayload
        });
      }
    }

    return { messageId, wakeIds };
  }

  async approveWake(input: ApproveWakeInput): Promise<void> {
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "wake.approved",
      run_id: input.runId,
      task_id: input.taskId,
      wake_id: input.wakeId,
      payload: {
        source_message_id: input.sourceMessageId,
        source_channel_kind: input.sourceChannelKind,
        source_agent_id: input.sourceAgentId,
        target_agent_id: input.targetAgentId,
        intent: input.intent,
        route: "management",
        reason: "management approved wake request",
        approver_agent_id: input.approverAgentId
      }
    });
  }

  async rejectWake(input: RejectWakeInput): Promise<void> {
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "wake.rejected",
      run_id: input.runId,
      task_id: input.taskId,
      wake_id: input.wakeId,
      payload: {
        source_message_id: input.sourceMessageId,
        source_channel_kind: input.sourceChannelKind,
        source_agent_id: input.sourceAgentId,
        target_agent_id: input.targetAgentId,
        intent: input.intent,
        route: "management",
        reason: "management rejected wake request",
        reject_reason: input.rejectReason
      }
    });
  }
}
```

- [ ] **Step 4: Run service tests**

Run:

```bash
pnpm --filter @aster/server test -- wake-service.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/orchestration/wake-service.ts apps/server/tests/wake-service.test.ts
git commit -m "feat: add wake routing service"
```

## Task 3: HTTP API For Chat And Wake Decisions

**Files:**
- Modify: `apps/server/src/http/routes.ts`
- Modify: `apps/server/tests/http.test.ts`

- [ ] **Step 1: Write failing route tests**

Replace the existing message append test in `apps/server/tests/http.test.ts` with this test, and add the second test below it:

```ts
  it("posts structured messages through the wake service", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [];
    let nextMessage = 1;
    let nextWake = 1;

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => `2026-04-27T00:00:0${events.length}.000Z`,
      ids: {
        message: () => `msg_${nextMessage++}`,
        wake: () => `wake_${nextWake++}`,
        task: () => "task_followup_1"
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        task_id: "task_1",
        agent_id: "planner",
        content: "@worker_a please inspect the test failure",
        source: "agent",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual(["message.appended", "wake.requested", "wake.routed"]);

    await app.close();
  });

  it("lists channels, messages, pending wakes, and accepts management decisions", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "@worker_a check the API test",
          source: "agent",
          channel_kind: "task",
          visibility: "public",
          mentions: ["worker_a"],
          intent: "collaborate",
          thread_id: "task:task_1"
        }
      },
      {
        ts: "2026-04-27T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-27T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => "2026-04-27T00:01:00.000Z",
      ids: {
        message: () => "msg_2",
        wake: () => "wake_2",
        task: () => "task_followup_1"
      }
    });

    const channels = await app.inject({ method: "GET", url: "/api/runs/run_1/channels" });
    const messages = await app.inject({ method: "GET", url: "/api/runs/run_1/messages?thread_id=task:task_1" });
    const wakes = await app.inject({ method: "GET", url: "/api/runs/run_1/wake-requests?status=pending_management" });
    const approved = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/approve",
      payload: { approver_agent_id: "manager" }
    });
    const converted = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/convert-task-update",
      payload: {
        title: "Follow up API test failure",
        owner_paths: ["apps/server/tests/http.test.ts"],
        validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"]
      }
    });

    expect(channels.statusCode).toBe(200);
    expect(channels.json()).toMatchObject([{ id: "task:task_1", channel_kind: "task", message_count: 1 }]);
    expect(messages.statusCode).toBe(200);
    expect(messages.json()).toMatchObject([{ id: "msg_1", content: "@worker_a check the API test" }]);
    expect(wakes.statusCode).toBe(200);
    expect(wakes.json()).toMatchObject([{ id: "wake_1", status: "pending_management" }]);
    expect(approved.statusCode).toBe(200);
    expect(converted.statusCode).toBe(200);
    expect(events.at(-2)).toMatchObject({ type: "wake.approved", wake_id: "wake_1" });
    expect(events.at(-1)).toMatchObject({
      type: "task.proposed",
      task_id: "task_followup_1",
      payload: {
        title: "Follow up API test failure",
        owner_paths: ["apps/server/tests/http.test.ts"],
        validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"],
        source_wake_id: "wake_1"
      }
    });

    await app.close();
  });
```

- [ ] **Step 2: Run route tests to verify they fail**

Run:

```bash
pnpm --filter @aster/server test -- http.test.ts
```

Expected: FAIL because `registerRoutes` does not accept `ids` and the new endpoints are missing.

- [ ] **Step 3: Extend route dependencies and validation**

In `apps/server/src/http/routes.ts`, import `WakeService`, `ChannelKind`, `MessageIntent`, `MessageSource`, `MessageVisibility`, and `WakeIntent`. Extend `RouteDeps`:

```ts
  ids: {
    message: () => string;
    wake: () => string;
    task: () => string;
  };
```

Use these validators:

```ts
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

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
```

- [ ] **Step 4: Route message posting through WakeService**

Inside `registerRoutes`, create:

```ts
  const wakeService = new WakeService({
    appendEvent: deps.appendEvent,
    now: deps.now,
    ids: deps.ids
  });
```

Replace the old `/api/runs/:runId/messages` handler with:

```ts
    const result = await wakeService.postMessage({
      runId: request.params.runId,
      taskId: optionalString(request.body.task_id),
      agentId: optionalString(request.body.agent_id),
      content: request.body.content,
      source: messageSource(request.body.source),
      channelKind: channelKind(request.body.channel_kind),
      visibility: messageVisibility(request.body.visibility),
      intent: messageIntent(request.body.intent)
    });

    return { message_id: result.messageId, wake_ids: result.wakeIds };
```

- [ ] **Step 5: Add read and decision endpoints**

Add these endpoints in `registerRoutes`:

```ts
  app.get<{ Params: { runId: string } }>("/api/runs/:runId/channels", async (request) => {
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

  app.get<{ Params: { runId: string }; Querystring: { thread_id?: string } }>(
    "/api/runs/:runId/messages",
    async (request) => {
      const state = projectEvents(await deps.readEvents());
      return Object.values(state.messages).filter(
        (message) =>
          message.run_id === request.params.runId &&
          (!request.query.thread_id || message.thread_id === request.query.thread_id)
      );
    }
  );

  app.get<{ Params: { runId: string }; Querystring: { status?: string } }>(
    "/api/runs/:runId/wake-requests",
    async (request) => {
      const state = projectEvents(await deps.readEvents());
      return Object.values(state.wakeRequests).filter(
        (wake) => wake.run_id === request.params.runId && (!request.query.status || wake.status === request.query.status)
      );
    }
  );
```

For `approve` and `reject`, load the projected wake first and return `404` if missing:

```ts
  app.post<{ Params: { runId: string; wakeId: string }; Body: unknown }>(
    "/api/runs/:runId/wake-requests/:wakeId/approve",
    async (request, reply) => {
      const body = isRecord(request.body) ? request.body : {};
      const state = projectEvents(await deps.readEvents());
      const wake = state.wakeRequests[request.params.wakeId];
      if (!wake || wake.run_id !== request.params.runId) {
        reply.code(404);
        return { error: "wake request not found" };
      }
      await wakeService.approveWake({
        runId: wake.run_id,
        taskId: wake.task_id,
        wakeId: wake.id,
        sourceMessageId: wake.source_message_id,
        sourceChannelKind: wake.source_channel_kind,
        sourceAgentId: wake.source_agent_id,
        targetAgentId: wake.target_agent_id,
        intent: wake.intent,
        approverAgentId: optionalString(body.approver_agent_id)
      });
      return { ok: true };
    }
  );

  app.post<{ Params: { runId: string; wakeId: string }; Body: unknown }>(
    "/api/runs/:runId/wake-requests/:wakeId/reject",
    async (request, reply) => {
      const body = isRecord(request.body) ? request.body : {};
      const state = projectEvents(await deps.readEvents());
      const wake = state.wakeRequests[request.params.wakeId];
      if (!wake || wake.run_id !== request.params.runId) {
        reply.code(404);
        return { error: "wake request not found" };
      }
      await wakeService.rejectWake({
        runId: wake.run_id,
        taskId: wake.task_id,
        wakeId: wake.id,
        sourceMessageId: wake.source_message_id,
        sourceChannelKind: wake.source_channel_kind,
        sourceAgentId: wake.source_agent_id,
        targetAgentId: wake.target_agent_id,
        intent: wake.intent as WakeIntent,
        rejectReason: optionalString(body.reject_reason) ?? "management rejected wake request"
      });
      return { ok: true };
    }
  );
```

Add the conversion endpoint:

```ts
  app.post<{ Params: { runId: string; wakeId: string }; Body: unknown }>(
    "/api/runs/:runId/wake-requests/:wakeId/convert-task-update",
    async (request, reply) => {
      const body = isRecord(request.body) ? request.body : {};
      const title = optionalString(body.title);
      if (!title) {
        reply.code(400);
        return { error: "title must be a string" };
      }

      const state = projectEvents(await deps.readEvents());
      const wake = state.wakeRequests[request.params.wakeId];
      if (!wake || wake.run_id !== request.params.runId) {
        reply.code(404);
        return { error: "wake request not found" };
      }

      await wakeService.approveWake({
        runId: wake.run_id,
        taskId: wake.task_id,
        wakeId: wake.id,
        sourceMessageId: wake.source_message_id,
        sourceChannelKind: wake.source_channel_kind,
        sourceAgentId: wake.source_agent_id,
        targetAgentId: wake.target_agent_id,
        intent: wake.intent,
        approverAgentId: optionalString(body.approver_agent_id)
      });

      const taskId = deps.ids.task();
      await deps.appendEvent({
        ts: deps.now(),
        type: "task.proposed",
        run_id: wake.run_id,
        task_id: taskId,
        payload: {
          title,
          owner_paths: stringArray(body.owner_paths),
          validation_commands: stringArray(body.validation_commands),
          source_wake_id: wake.id,
          source_message_id: wake.source_message_id
        }
      });

      return { ok: true, task_id: taskId };
    }
  );
```

- [ ] **Step 6: Update server entry IDs**

In `apps/server/src/index.ts`, import `nanoid` and pass IDs to `registerRoutes`:

```ts
import { nanoid } from "nanoid";
```

```ts
  ids: {
    message: () => `msg_${nanoid(10)}`,
    wake: () => `wake_${nanoid(10)}`,
    task: () => `task_${nanoid(10)}`
  }
```

Update every existing `registerRoutes()` call in `apps/server/tests/http.test.ts` to include the new `ids` object, even tests that only read `/api/state`.

- [ ] **Step 7: Run HTTP tests and server lint**

Run:

```bash
pnpm --filter @aster/server test -- http.test.ts
pnpm --filter @aster/server lint
```

Expected: PASS for both commands.

- [ ] **Step 8: Commit**

```bash
git add apps/server/src/http/routes.ts apps/server/src/index.ts apps/server/tests/http.test.ts
git commit -m "feat: expose chat and wake HTTP routes"
```

## Task 4: Frontend Conversation Data And UI

**Files:**
- Modify: `apps/web/src/api.ts`
- Modify: `apps/web/src/views/ConversationView.tsx`
- Modify: `apps/web/src/styles.css`
- Modify: `apps/web/tests/App.test.tsx`

- [ ] **Step 1: Write failing UI tests**

Add this test to `apps/web/tests/App.test.tsx`:

```ts
  it("shows channels, wake status, and management actions in the conversation view", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    expect(screen.getByRole("button", { name: "运行公共频道 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "任务 task_worker_a 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "私聊 worker_a" })).toBeTruthy();
    expect(screen.getByText("待管理审批")).toBeTruthy();
    expect(screen.getByRole("button", { name: "批准唤醒 worker_b" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "拒绝唤醒 worker_b" })).toBeTruthy();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @aster/web test -- App.test.tsx
```

Expected: FAIL because channel buttons and wake actions do not exist.

- [ ] **Step 3: Extend frontend data types and demo state**

In `apps/web/src/api.ts`, add:

```ts
export type ChannelKind = "dm" | "task" | "run" | "management";
export type MessageIntent = "chat" | "collaborate" | "structure_change" | "task_update_request";
export type WakeStatus = "requested" | "pending_management" | "approved" | "rejected" | "executed" | "expired";

export type ChannelSummary = {
  id: string;
  label: string;
  kind: ChannelKind;
  messageCount: number;
  active: boolean;
};

export type WakeRequestSummary = {
  id: string;
  targetAgentId: string;
  status: WakeStatus;
  intent: Exclude<MessageIntent, "chat">;
  reason: string;
  sourceMessageId: string;
};
```

Extend `ConversationMessage`:

```ts
  threadId: string;
  intent: MessageIntent;
  mentions: string[];
  wakeStatus?: WakeStatus;
```

Extend `DemoState`:

```ts
  channels: ChannelSummary[];
  wakeRequests: WakeRequestSummary[];
```

Add demo channels:

```ts
  channels: [
    { id: "run:demo", label: "运行公共频道", kind: "run", messageCount: 1, active: false },
    { id: "task:task_worker_a", label: "任务 task_worker_a", kind: "task", messageCount: 2, active: true },
    { id: "dm:demo:controller:worker_a", label: "私聊 worker_a", kind: "dm", messageCount: 1, active: false },
    { id: "management:demo", label: "管理频道", kind: "management", messageCount: 1, active: false }
  ],
```

Add demo wake requests:

```ts
  wakeRequests: [
    {
      id: "wake_worker_b",
      targetAgentId: "worker_b",
      status: "pending_management",
      intent: "collaborate",
      reason: "群聊中明确 @worker_b，需要管理层批准唤醒。",
      sourceMessageId: "msg_3"
    }
  ],
```

Update each existing demo message with `threadId`, `intent`, `mentions`, and optional `wakeStatus`.

- [ ] **Step 4: Replace ConversationView layout**

Replace `apps/web/src/views/ConversationView.tsx` with a three-column layout:

```tsx
import { Bell, Check, Hash, LockKeyhole, MessageCircle, Send, X } from "lucide-react";
import type { ChannelKind, DemoState } from "../api";

const channelIcon: Record<ChannelKind, typeof Hash> = {
  run: Hash,
  task: MessageCircle,
  dm: Bell,
  management: LockKeyhole
};

const wakeStatusLabel = {
  requested: "已请求",
  pending_management: "待管理审批",
  approved: "已批准",
  rejected: "已拒绝",
  executed: "已唤醒",
  expired: "已过期"
};

export function ConversationView(props: { state: DemoState }) {
  const activeChannel = props.state.channels.find((channel) => channel.active) ?? props.state.channels[0];
  const activeMessages = props.state.messages.filter((message) => message.threadId === activeChannel.id);
  const pendingWakes = props.state.wakeRequests.filter((wake) => wake.status === "pending_management");

  return (
    <div className="conversation-shell">
      <aside className="conversation-rail panel" aria-label="会话频道">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Channels</span>
            <h2>协作频道</h2>
          </div>
        </div>
        <div className="channel-list">
          {props.state.channels.map((channel) => {
            const Icon = channelIcon[channel.kind];
            return (
              <button className={channel.active ? "channel active" : "channel"} key={channel.id} type="button">
                <Icon size={16} aria-hidden="true" />
                <span>{channel.label}</span>
                <strong>{channel.messageCount}</strong>
              </button>
            );
          })}
        </div>
      </aside>

      <section className="panel chat-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Conversation</span>
            <h1>{activeChannel.label}</h1>
          </div>
          <span className="chat-context">运行 #{props.state.run.id}</span>
        </div>

        <div className="message-list">
          {activeMessages.map((message) => (
            <article className={`message message--${message.tone}`} key={message.id}>
              <header>
                <strong>{message.author}</strong>
                <span>{message.time}</span>
              </header>
              <p>{message.body}</p>
              <footer>
                <span>{message.intent}</span>
                {message.mentions.map((mention) => (
                  <span key={`${message.id}-${mention}`}>@{mention}</span>
                ))}
                {message.wakeStatus ? <span>{wakeStatusLabel[message.wakeStatus]}</span> : null}
              </footer>
            </article>
          ))}
        </div>

        <form className="composer">
          <label>
            <span>输入消息</span>
            <textarea defaultValue={`@worker_b 请检查 ${props.state.run.id} 的验证输出。`} />
          </label>
          <div className="composer-actions">
            <select aria-label="消息意图" defaultValue="collaborate">
              <option value="chat">仅讨论</option>
              <option value="collaborate">协作</option>
              <option value="task_update_request">任务变更</option>
              <option value="structure_change">结构调整</option>
            </select>
            <button type="button">
              <Send size={16} aria-hidden="true" />
              发送
            </button>
          </div>
        </form>
      </section>

      <aside className="conversation-context panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Wake Queue</span>
            <h2>唤醒队列</h2>
          </div>
          <span className="panel-count">{pendingWakes.length} 项</span>
        </div>
        <div className="wake-list">
          {pendingWakes.map((wake) => (
            <article className="wake-card" key={wake.id}>
              <span>{wakeStatusLabel[wake.status]}</span>
              <h3>@{wake.targetAgentId}</h3>
              <p>{wake.reason}</p>
              <div className="wake-actions">
                <button type="button" aria-label={`批准唤醒 ${wake.targetAgentId}`}>
                  <Check size={15} aria-hidden="true" />
                </button>
                <button type="button" aria-label={`拒绝唤醒 ${wake.targetAgentId}`}>
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </aside>
    </div>
  );
}
```

- [ ] **Step 5: Add conversation styles**

Append focused styles to `apps/web/src/styles.css` for:

```css
.conversation-shell {
  display: grid;
  gap: 18px;
  grid-template-columns: 260px minmax(0, 1fr) 300px;
}

.conversation-rail,
.conversation-context {
  align-self: start;
}

.channel-list,
.wake-list {
  display: grid;
  gap: 10px;
}

.channel {
  align-items: center;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--line);
  border-radius: 18px;
  cursor: pointer;
  display: grid;
  gap: 10px;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  padding: 12px;
  text-align: left;
}

.channel.active {
  background: #173f3a;
  color: #f8fbf8;
}

.channel span {
  overflow-wrap: anywhere;
}

.chat-panel h1 {
  font-size: clamp(1.6rem, 3vw, 2.5rem);
  letter-spacing: 0;
}

.message-list {
  display: grid;
  gap: 12px;
}

.message footer {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.message footer span,
.wake-card > span {
  background: rgba(36, 114, 106, 0.08);
  border: 1px solid rgba(36, 114, 106, 0.12);
  border-radius: 999px;
  color: var(--accent-strong);
  font-size: 0.78rem;
  padding: 4px 8px;
}

.composer {
  border-top: 1px solid var(--line);
  display: grid;
  gap: 12px;
  margin-top: 18px;
  padding-top: 18px;
}

.composer label {
  display: grid;
  gap: 8px;
}

.composer textarea,
.composer select {
  background: rgba(255, 255, 255, 0.74);
  border: 1px solid var(--line);
  border-radius: 16px;
  color: var(--slate);
}

.composer textarea {
  min-height: 96px;
  padding: 12px;
  resize: vertical;
}

.composer select {
  padding: 10px 12px;
}

.composer-actions,
.wake-actions {
  align-items: center;
  display: flex;
  gap: 10px;
  justify-content: flex-end;
}

.composer-actions button,
.wake-actions button {
  align-items: center;
  background: #173f3a;
  border: 0;
  border-radius: 14px;
  color: #f8fbf8;
  cursor: pointer;
  display: inline-flex;
  gap: 8px;
  justify-content: center;
  min-height: 40px;
  padding: 10px 13px;
}

.wake-actions button:last-child {
  background: #7b3f35;
}

.wake-card {
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--line);
  border-radius: 18px;
  display: grid;
  gap: 10px;
  padding: 14px;
}

@media (max-width: 1120px) {
  .conversation-shell {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 6: Run web tests**

Run:

```bash
pnpm --filter @aster/web test -- App.test.tsx
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/api.ts apps/web/src/views/ConversationView.tsx apps/web/src/styles.css apps/web/tests/App.test.tsx
git commit -m "feat: add agent conversation workspace"
```

## Task 5: Wake Summaries In Overview And Run Views

**Files:**
- Modify: `apps/web/src/views/OverviewView.tsx`
- Modify: `apps/web/src/views/RunView.tsx`
- Modify: `apps/web/src/styles.css`
- Modify: `apps/web/tests/App.test.tsx`

- [ ] **Step 1: Write failing summary tests**

Add this test to `apps/web/tests/App.test.tsx`:

```ts
  it("summarizes pending wake work in overview and run views", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "总览" }));
    expect(screen.getByText("待处理唤醒")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "运行" }));
    expect(screen.getByText("会话影响")).toBeTruthy();
    expect(screen.getByText("最近唤醒决策")).toBeTruthy();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @aster/web test -- App.test.tsx
```

Expected: FAIL because summary labels do not exist.

- [ ] **Step 3: Add overview metric and management queue panel**

In `apps/web/src/views/OverviewView.tsx`, compute:

```ts
  const pendingWakes = props.state.wakeRequests.filter((wake) => wake.status === "pending_management");
```

Add a fourth metric card:

```tsx
        <article className="metric-card">
          <span>待处理唤醒</span>
          <strong>{pendingWakes.length}</strong>
        </article>
```

Add a panel after the existing `view-grid`:

```tsx
      <section className="panel wake-summary-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Management</span>
            <h2>管理待办</h2>
          </div>
          <span className="panel-count">{pendingWakes.length} 项</span>
        </div>
        <div className="wake-summary-list">
          {pendingWakes.map((wake) => (
            <article className="wake-summary-row" key={wake.id}>
              <strong>@{wake.targetAgentId}</strong>
              <span>{wake.reason}</span>
            </article>
          ))}
        </div>
      </section>
```

- [ ] **Step 4: Add run view conversation impact**

In `apps/web/src/views/RunView.tsx`, compute:

```ts
  const pendingWakes = props.state.wakeRequests.filter((wake) => wake.status === "pending_management");
  const recentWake = props.state.wakeRequests[0];
```

Add a second side panel below file ownership:

```tsx
        <aside className="panel run-side">
          <span className="eyebrow">Conversation</span>
          <h2>会话影响</h2>
          <p>当前运行共有 {props.state.messages.length} 条协作消息，{pendingWakes.length} 条唤醒需要管理层处理。</p>
          <div className="wake-decision">
            <span>最近唤醒决策</span>
            <strong>{recentWake ? `@${recentWake.targetAgentId}` : "无"}</strong>
          </div>
        </aside>
```

Wrap the two side panels in a container:

```tsx
        <div className="run-side-stack">
          ...existing file ownership aside...
          ...new conversation aside...
        </div>
```

- [ ] **Step 5: Add summary styles**

Append:

```css
.metric-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.wake-summary-list,
.run-side-stack {
  display: grid;
  gap: 12px;
}

.wake-summary-row {
  align-items: center;
  background: var(--card-strong);
  border: 1px solid var(--line);
  border-radius: 18px;
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(120px, 0.24fr) minmax(0, 1fr);
  padding: 14px;
}

.wake-summary-row span {
  color: var(--muted);
  overflow-wrap: anywhere;
}

.wake-decision {
  background: rgba(36, 114, 106, 0.08);
  border: 1px solid rgba(36, 114, 106, 0.12);
  border-radius: 18px;
  display: grid;
  gap: 6px;
  margin-top: 14px;
  padding: 12px;
}

.wake-decision span {
  color: var(--muted);
  font-size: 0.84rem;
}

@media (max-width: 920px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .wake-summary-row {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 6: Run web tests and build**

Run:

```bash
pnpm --filter @aster/web test -- App.test.tsx
pnpm --filter @aster/web lint
pnpm --filter @aster/web build
```

Expected: PASS for all commands.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/views/OverviewView.tsx apps/web/src/views/RunView.tsx apps/web/src/styles.css apps/web/tests/App.test.tsx
git commit -m "feat: summarize wake queue in workspace views"
```

## Task 6: Final Verification And Documentation

**Files:**
- Modify: `README.md`
- Modify: `docs/verification.md`

- [ ] **Step 1: Document M4a behavior**

In `README.md`, add a short section after the current usage content:

```md
## Agent Chat And Wake

Aster models collaboration inside a single run. Messages are stored as `message.appended` events, while wake routing and management decisions are stored as `wake.*` events. Direct `@agent` collaboration messages can be auto-approved, group mentions enter the management queue, and structural or task-change intents require management review.
```

- [ ] **Step 2: Document verification**

In `docs/verification.md`, add:

````md
## Agent Chat And Wake M4a

Run these commands after changing chat, wake, API, or workspace UI behavior:

```bash
pnpm --filter @aster/server test -- events.test.ts wake-service.test.ts http.test.ts
pnpm --filter @aster/web test -- App.test.tsx
pnpm test
pnpm lint
pnpm build
```
````

- [ ] **Step 3: Run full verification**

Run:

```bash
pnpm test
pnpm lint
pnpm build
```

Expected: PASS for all commands.

- [ ] **Step 4: Commit**

```bash
git add README.md docs/verification.md
git commit -m "docs: describe agent chat and wake verification"
```

## Self-Review Notes

- Spec coverage: Tasks 1-3 cover event model, routing, API, task-update conversion, and projected state. Tasks 4-5 cover conversation UI, wake feedback, overview, and run summaries. Task 6 covers verification docs.
- Scope boundary: M4a does not connect approved wake requests to live Codex stdin or process lifecycle. That remains outside this plan and should become its own spec or implementation plan.
- Testing strategy: every behavioral layer starts with a failing test, then implementation, then focused verification and commit.
