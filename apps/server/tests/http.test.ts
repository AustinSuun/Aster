import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { AsterEvent } from "../src/events/types";
import { registerRoutes } from "../src/http/routes";

const fixedNow = "2026-04-24T00:01:00.000Z";

const createIds = () => ({
  message: () => "msg_1",
  wake: () => "wake_1",
  task: () => "task_followup_1"
});

describe("HTTP routes", () => {
  it("returns projected state from the event log", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "add routes",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({ method: "GET", url: "/api/state" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      runs: {
        run_1: {
          id: "run_1",
          goal: "ship HTTP API",
          repo_path: "/repo",
          status: "running"
        }
      },
      tasks: {
        task_1: {
          id: "task_1",
          run_id: "run_1",
          title: "add routes",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"],
          status: "proposed"
        }
      }
    });

    await app.close();
  });

  it("posts structured messages through WakeService", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        task_id: "task_1",
        agent_id: "manager_1",
        content: "focus on tests",
        source: "manager",
        intent: "task_update_request",
        visibility: "management"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: fixedNow,
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "manager_1",
        message_id: "msg_1",
        payload: {
          content: "focus on tests",
          source: "manager",
          channel_kind: "management",
          visibility: "management",
          mentions: [],
          intent: "task_update_request",
          thread_id: "management:task_1"
        }
      }
    ]);

    await app.close();
  });

  it("rejects management visibility when channel_kind is explicitly non-management", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        task_id: "task_1",
        agent_id: "manager_1",
        content: "keep this in the manager lane",
        source: "manager",
        channel_kind: "task",
        intent: "task_update_request",
        visibility: "management"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "management visibility requires channel_kind management"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      }
    ]);

    await app.close();
  });

  it("rejects user messages that include agent_id and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_1",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "worker_1",
        content: "spoofed sender",
        source: "user",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "agent_id is not allowed when source is user"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_1",
        payload: {
          role: "worker"
        }
      }
    ]);

    await app.close();
  });

  it("rejects management channel_kind with public visibility and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        task_id: "task_1",
        agent_id: "manager_1",
        content: "manager-only thread leaked public",
        source: "manager",
        channel_kind: "management",
        intent: "task_update_request",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "management channel_kind requires management visibility"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      }
    ]);

    await app.close();
  });

  it("accepts target_agent_id for DM context-only replies without creating wakes", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "following up without a fresh mention",
        source: "agent",
        channel_kind: "dm",
        target_agent_id: "worker_a",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: fixedNow,
        type: "message.appended",
        run_id: "run_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "following up without a fresh mention",
          source: "agent",
          channel_kind: "dm",
          visibility: "public",
          mentions: [],
          intent: "collaborate",
          thread_id: "dm:run_1:planner:worker_a"
        }
      }
    ]);

    await app.close();
  });

  it("routes DM context-only structure changes to management for the target agent", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.closed",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {}
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "please reorganize the task breakdown",
        source: "agent",
        channel_kind: "dm",
        target_agent_id: "worker_a",
        intent: "structure_change",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: ["wake_1"] });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.closed",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {}
      },
      {
        ts: fixedNow,
        type: "message.appended",
        run_id: "run_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "please reorganize the task breakdown",
          source: "agent",
          channel_kind: "dm",
          visibility: "public",
          mentions: [],
          intent: "structure_change",
          thread_id: "dm:run_1:planner:worker_a"
        }
      },
      {
        ts: fixedNow,
        type: "wake.requested",
        run_id: "run_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "dm",
          source_agent_id: "planner",
          target_agent_id: "worker_a",
          intent: "structure_change",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: fixedNow,
        type: "wake.routed",
        run_id: "run_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "dm",
          source_agent_id: "planner",
          target_agent_id: "worker_a",
          intent: "structure_change",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      }
    ]);

    await app.close();
  });

  it("rejects dm target_agent_id values that do not belong to the run and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "following up without a fresh mention",
        source: "agent",
        channel_kind: "dm",
        target_agent_id: "ghost",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "target_agent_id must reference an agent in the run" });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ]);

    await app.close();
  });

  it("rejects dm messages when the first mention does not match target_agent_id and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "reviewer",
        payload: {
          role: "reviewer"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "@reviewer please coordinate on this",
        source: "agent",
        channel_kind: "dm",
        target_agent_id: "worker_a",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "target_agent_id must match the first @mention for dm messages"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "reviewer",
        payload: {
          role: "reviewer"
        }
      }
    ]);

    await app.close();
  });

  it("rejects dm messages with more than one mention and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "reviewer",
        payload: {
          role: "reviewer"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "@worker_a sync with @reviewer",
        source: "agent",
        channel_kind: "dm",
        target_agent_id: "worker_a",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "dm messages may mention at most one agent"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "reviewer",
        payload: {
          role: "reviewer"
        }
      }
    ]);

    await app.close();
  });

  it("rejects unknown mentioned agents and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "@ghost please review the failing test",
        source: "agent",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "mentioned agents must exist in the run" });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ]);

    await app.close();
  });

  it("rejects agent messages without agent_id and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        content: "missing sender provenance",
        source: "agent",
        intent: "chat",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "agent_id is required when source is agent"
    });
    expect(events).toEqual([]);

    await app.close();
  });

  it("rejects manager messages without agent_id and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        content: "missing manager provenance",
        source: "manager",
        intent: "chat",
        visibility: "management"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "agent_id is required when source is manager"
    });
    expect(events).toEqual([]);

    await app.close();
  });

  it("rejects manager messages with non-manager agent_id and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "worker_a",
        content: "invalid manager provenance",
        source: "manager",
        intent: "chat",
        visibility: "management"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "agent_id must reference a manager agent in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ]);

    await app.close();
  });

  it("accepts manager messages with manager agent_id", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "manager_1",
        content: "validated manager provenance",
        source: "manager",
        intent: "chat",
        visibility: "management"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: fixedNow,
        type: "message.appended",
        run_id: "run_1",
        agent_id: "manager_1",
        message_id: "msg_1",
        payload: {
          content: "validated manager provenance",
          source: "manager",
          channel_kind: "management",
          visibility: "management",
          mentions: [],
          intent: "chat",
          thread_id: "management:run_1"
        }
      }
    ]);

    await app.close();
  });

  it("rejects message agent_id values that do not belong to the run and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "ghost",
        content: "unknown sender",
        source: "agent",
        intent: "chat",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "agent_id must reference an agent in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_a",
        payload: {
          role: "worker"
        }
      }
    ]);

    await app.close();
  });

  it("appends rejected wake events when the mentioned target is already running", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_2",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "@worker_2 please review the failing test",
        source: "agent",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: ["wake_1"] });
    expect(events.slice(2).map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.rejected"
    ]);
    expect(events[3]).toMatchObject({
      type: "wake.requested",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_2",
        reason: "target agent is already running"
      }
    });
    expect(events[4]).toMatchObject({
      type: "wake.routed",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_2",
        status: "rejected",
        reason: "target agent is already running"
      }
    });
    expect(events[5]).toMatchObject({
      type: "wake.rejected",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_2",
        reject_reason: "already_running",
        reason: "target agent is already running"
      }
    });

    await app.close();
  });

  it("treats resumed agents as already running for wake rejection", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: {
          role: "planner"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.resumed",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_2",
        payload: {
          role: "worker"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        agent_id: "planner",
        content: "@worker_2 please review the failing test",
        source: "agent",
        intent: "collaborate",
        visibility: "public"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message_id: "msg_1", wake_ids: ["wake_1"] });
    expect(events.slice(2).map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.rejected"
    ]);
    expect(events[5]).toMatchObject({
      type: "wake.rejected",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_2",
        reject_reason: "already_running",
        reason: "target agent is already running"
      }
    });

    await app.close();
  });

  it("lists channels, messages, and wake requests, and handles wake actions", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-23T23:59:57.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-23T23:59:58.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_2",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-23T23:59:59.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_3",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "@worker_2 prepare a follow-up",
          source: "agent",
          channel_kind: "task",
          visibility: "public",
          mentions: ["worker_2"],
          intent: "task_update_request",
          thread_id: "task:task_1"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_reject",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_reject",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:04.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_3",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:05.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_3",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:06.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_4",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:07.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_4",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:08.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_collaborate",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_5",
          intent: "collaborate",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:09.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_collaborate",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_5",
          intent: "collaborate",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:10.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approved",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_6",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:11.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approved",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_6",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:12.000Z",
        type: "wake.approved",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approved",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_6",
          intent: "task_update_request",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager_seeded"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const channelsResponse = await app.inject({
      method: "GET",
      url: "/api/runs/run_1/channels"
    });
    expect(channelsResponse.statusCode).toBe(200);
    expect(channelsResponse.json()).toEqual([
      {
        id: "task:task_1",
        run_id: "run_1",
        task_id: "task_1",
        channel_kind: "task",
        visibility: "public",
        message_count: 1,
        updated_at: "2026-04-24T00:00:01.000Z"
      }
    ]);

    const messagesResponse = await app.inject({
      method: "GET",
      url: "/api/runs/run_1/messages?thread_id=task:task_1"
    });
    expect(messagesResponse.statusCode).toBe(200);
    expect(messagesResponse.json()).toEqual([
      {
        id: "msg_1",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        content: "@worker_2 prepare a follow-up",
        source: "agent",
        channel_kind: "task",
        visibility: "public",
        mentions: ["worker_2"],
        intent: "task_update_request",
        thread_id: "task:task_1",
        created_at: "2026-04-24T00:00:01.000Z",
        updated_at: "2026-04-24T00:00:01.000Z"
      }
    ]);

    const wakesResponse = await app.inject({
      method: "GET",
      url: "/api/runs/run_1/wake-requests?status=pending_management"
    });
    expect(wakesResponse.statusCode).toBe(200);
    expect(wakesResponse.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "wake_reject",
          status: "pending_management"
        }),
        expect.objectContaining({
          id: "wake_approve",
          status: "pending_management"
        }),
        expect.objectContaining({
          id: "wake_convert",
          status: "pending_management"
        }),
        expect.objectContaining({
          id: "wake_collaborate",
          status: "pending_management"
        })
      ])
    );

    const missingTitleResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approve/convert-task-update",
      payload: {}
    });
    expect(missingTitleResponse.statusCode).toBe(400);
    expect(missingTitleResponse.json()).toEqual({ error: "title must be a string" });

    const nonStringTitleResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approve/convert-task-update",
      payload: { title: 42 }
    });
    expect(nonStringTitleResponse.statusCode).toBe(400);
    expect(nonStringTitleResponse.json()).toEqual({ error: "title must be a string" });

    const rejectResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_reject/reject",
      payload: {}
    });
    expect(rejectResponse.statusCode).toBe(200);
    expect(rejectResponse.json()).toEqual({ ok: true });
    expect(events.at(-1)).toEqual({
      ts: fixedNow,
      type: "wake.rejected",
      run_id: "run_1",
      task_id: "task_1",
      wake_id: "wake_reject",
      payload: {
        source_message_id: "msg_1",
        source_channel_kind: "task",
        source_agent_id: "planner",
        target_agent_id: "worker_2",
        intent: "task_update_request",
        route: "management",
        reason: "management rejected wake request",
        reject_reason: "management rejected wake request"
      }
    });

    const approveResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approve/approve",
      payload: { approver_agent_id: "manager_1" }
    });
    expect(approveResponse.statusCode).toBe(200);
    expect(approveResponse.json()).toEqual({ ok: true });
    expect(events.at(-1)).toEqual({
      ts: fixedNow,
      type: "wake.approved",
      run_id: "run_1",
      task_id: "task_1",
      wake_id: "wake_approve",
      payload: {
        source_message_id: "msg_1",
        source_channel_kind: "task",
        source_agent_id: "planner",
        target_agent_id: "worker_3",
        intent: "task_update_request",
        route: "management",
        reason: "management approved wake request",
        approver_agent_id: "manager_1"
      }
    });

    const convertResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: {
        approver_agent_id: "manager_2",
        title: "Follow up on worker request",
        owner_paths: ["apps/server/src/http", "apps/server/tests"],
        validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"]
      }
    });
    expect(convertResponse.statusCode).toBe(200);
    expect(convertResponse.json()).toEqual({ ok: true, task_id: "task_followup_1" });
    expect(events.slice(-2)).toEqual([
      {
        ts: fixedNow,
        type: "wake.approved",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_4",
          intent: "task_update_request",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager_2"
        }
      },
      {
        ts: fixedNow,
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_followup_1",
        payload: {
          title: "Follow up on worker request",
          owner_paths: ["apps/server/src/http", "apps/server/tests"],
          validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"],
          source_wake_id: "wake_convert",
          source_message_id: "msg_1"
        }
      }
    ]);

    const approveNonPendingResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approved/approve",
      payload: { approver_agent_id: "manager_3" }
    });
    expect(approveNonPendingResponse.statusCode).toBe(409);
    expect(approveNonPendingResponse.json()).toEqual({
      error: "wake request is not pending management approval"
    });

    const rejectNonPendingResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approved/reject",
      payload: {}
    });
    expect(rejectNonPendingResponse.statusCode).toBe(409);
    expect(rejectNonPendingResponse.json()).toEqual({
      error: "wake request is not pending management approval"
    });

    const convertNonPendingResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_reject/convert-task-update",
      payload: { title: "Should fail" }
    });
    expect(convertNonPendingResponse.statusCode).toBe(409);
    expect(convertNonPendingResponse.json()).toEqual({
      error: "wake request is not pending management approval"
    });

    const convertWrongIntentResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_collaborate/convert-task-update",
      payload: { title: "Should also fail" }
    });
    expect(convertWrongIntentResponse.statusCode).toBe(409);
    expect(convertWrongIntentResponse.json()).toEqual({
      error: "wake request cannot be converted to a task update"
    });

    const convertTwiceResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: { title: "Should not append twice" }
    });
    expect(convertTwiceResponse.statusCode).toBe(200);
    expect(convertTwiceResponse.json()).toEqual({
      ok: true,
      task_id: "task_followup_1"
    });
    expect(
      events.filter(
        (event) =>
          event.type === "task.proposed" &&
          event.payload.source_wake_id === "wake_convert"
        )
    ).toHaveLength(1);

    await app.close();
  });

  it("does not reuse a task conversion from another run with the same source_wake_id", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-23T23:59:57.000Z",
        type: "task.proposed",
        run_id: "run_other",
        task_id: "task_foreign",
        payload: {
          title: "Foreign wake conversion",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"],
          source_wake_id: "wake_1",
          source_message_id: "msg_foreign"
        }
      },
      {
        ts: "2026-04-23T23:59:58.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-23T23:59:59.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "planner",
        payload: { role: "planner" }
      },
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "requires management approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/convert-task-update",
      payload: {
        approver_agent_id: "manager_1",
        title: "Current run follow-up",
        owner_paths: ["apps/server/src/http", "apps/server/tests"],
        validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, task_id: "task_followup_1" });
    expect(events.slice(-2)).toEqual([
      {
        ts: fixedNow,
        type: "wake.approved",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager_1"
        }
      },
      {
        ts: fixedNow,
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_followup_1",
        payload: {
          title: "Current run follow-up",
          owner_paths: ["apps/server/src/http", "apps/server/tests"],
          validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"],
          source_wake_id: "wake_1",
          source_message_id: "msg_1"
        }
      }
    ]);
    expect(
      events.filter(
        (event) =>
          event.type === "task.proposed" &&
          event.payload.source_wake_id === "wake_1" &&
          event.run_id === "run_1"
      )
    ).toHaveLength(1);

    await app.close();
  });

  it("returns wake requests sorted by updated_at ascending", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-23T23:59:58.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-23T23:59:59.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_2",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_later",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_later",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_earlier",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:04.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_earlier",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:05.000Z",
        type: "wake.approved",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_earlier",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager_1"
        }
      },
      {
        ts: "2026-04-24T00:00:06.000Z",
        type: "wake.approved",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_later",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager_2"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => [events[0], events[1], events[2], events[3], events[4], events[8], events[5], events[6], events[7]],
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/runs/run_1/wake-requests"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().map((wake: { id: string; updated_at: string }) => wake.id)).toEqual([
      "wake_earlier",
      "wake_later"
    ]);
    expect(response.json().map((wake: { id: string; updated_at: string }) => wake.updated_at)).toEqual([
      "2026-04-24T00:00:05.000Z",
      "2026-04-24T00:00:06.000Z"
    ]);

    await app.close();
  });

  it("rejects unknown approver_agent_id on wake approval and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approve/approve",
      payload: { approver_agent_id: "ghost_manager" }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "approver_agent_id must reference an agent in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ]);

    await app.close();
  });

  it("rejects non-manager approver_agent_id on wake approval and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_1",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approve/approve",
      payload: { approver_agent_id: "worker_1" }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "approver_agent_id must reference a manager agent in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "worker_1",
        payload: {
          role: "worker"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ]);

    await app.close();
  });

  it("rejects unknown approver_agent_id on wake task conversion and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: {
        approver_agent_id: "ghost_manager",
        title: "Follow up"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "approver_agent_id must reference an agent in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ]);

    await app.close();
  });

  it("rejects non-manager approver_agent_id on wake task conversion and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "reviewer_1",
        payload: {
          role: "reviewer"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: {
        approver_agent_id: "reviewer_1",
        title: "Follow up"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "approver_agent_id must reference a manager agent in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "reviewer_1",
        payload: {
          role: "reviewer"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_1",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ]);

    await app.close();
  });

  it("accepts manager approver_agent_id for wake approval and task conversion", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: {
          role: "manager"
        }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_approve",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_3",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval"
        }
      },
      {
        ts: "2026-04-24T00:00:04.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_3",
          intent: "task_update_request",
          route: "management",
          reason: "needs approval",
          status: "pending_management"
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const approveResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_approve/approve",
      payload: { approver_agent_id: "manager_1" }
    });

    expect(approveResponse.statusCode).toBe(200);
    expect(approveResponse.json()).toEqual({ ok: true });

    const convertResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: {
        approver_agent_id: "manager_1",
        title: "Follow up"
      }
    });

    expect(convertResponse.statusCode).toBe(200);
    expect(convertResponse.json()).toEqual({ ok: true, task_id: "task_followup_1" });
    expect(events).toContainEqual({
      ts: fixedNow,
      type: "wake.approved",
      run_id: "run_1",
      task_id: "task_1",
      wake_id: "wake_approve",
      payload: {
        source_message_id: "msg_1",
        source_channel_kind: "task",
        source_agent_id: "planner",
        target_agent_id: "worker_2",
        intent: "task_update_request",
        route: "management",
        reason: "management approved wake request",
        approver_agent_id: "manager_1"
      }
    });
    expect(events).toContainEqual({
      ts: fixedNow,
      type: "wake.approved",
      run_id: "run_1",
      task_id: "task_1",
      wake_id: "wake_convert",
      payload: {
        source_message_id: "msg_2",
        source_channel_kind: "task",
        source_agent_id: "planner",
        target_agent_id: "worker_3",
        intent: "task_update_request",
        route: "management",
        reason: "management approved wake request",
        approver_agent_id: "manager_1"
      }
    });

    await app.close();
  });

  it("rejects invalid message content without appending", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const missingContent = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {}
    });
    const nonStringContent = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: { content: 42 }
    });

    expect(missingContent.statusCode).toBe(400);
    expect(nonStringContent.statusCode).toBe(400);
    expect(events).toEqual([]);

    await app.close();
  });

  it.each([
    {
      name: "intent",
      payload: { content: "hello", intent: "invalid_intent" },
      error: "intent must be one of chat, collaborate, structure_change, task_update_request"
    },
    {
      name: "source",
      payload: { content: "hello", source: "invalid_source" },
      error: "source must be one of user, agent, manager"
    },
    {
      name: "visibility",
      payload: { content: "hello", visibility: "invalid_visibility" },
      error: "visibility must be one of public, management"
    },
    {
      name: "channel_kind",
      payload: { content: "hello", channel_kind: "invalid_channel" },
      error: "channel_kind must be one of dm, task, run, management"
    },
    {
      name: "dm target_agent_id",
      payload: { content: "hello", channel_kind: "dm" },
      error: "target_agent_id is required for dm messages"
    },
    {
      name: "task task_id",
      payload: { content: "hello", channel_kind: "task" },
      error: "task_id is required for task messages"
    }
  ])("rejects invalid message $name without appending", async ({ payload, error }) => {
    const app = Fastify();
    const events: AsterEvent[] = [];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error });
    expect(events).toEqual([]);

    await app.close();
  });

  it("rejects unknown task_id on message post and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        content: "post to unknown task",
        task_id: "task_missing"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "task_id must reference a task in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "existing task",
          owner_paths: ["apps/server/src/http"],
          validation_commands: ["pnpm test"]
        }
      }
    ]);

    await app.close();
  });

  it("rejects cross-run task_id on message post and appends no events", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo-a" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "run.created",
        run_id: "run_2",
        payload: { goal: "ship worker", repo_path: "/repo-b" }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "task.proposed",
        run_id: "run_2",
        task_id: "task_foreign",
        payload: {
          title: "foreign task",
          owner_paths: ["apps/worker"],
          validation_commands: ["pnpm test"]
        }
      }
    ];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        content: "post to foreign task",
        task_id: "task_foreign"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "task_id must reference a task in the run"
    });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo-a" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "run.created",
        run_id: "run_2",
        payload: { goal: "ship worker", repo_path: "/repo-b" }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "task.proposed",
        run_id: "run_2",
        task_id: "task_foreign",
        payload: {
          title: "foreign task",
          owner_paths: ["apps/worker"],
          validation_commands: ["pnpm test"]
        }
      }
    ]);

    await app.close();
  });

  it("rejects invalid wake status filters", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/runs/run_1/wake-requests?status=not_a_status"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "status must be one of requested, pending_management, approved, rejected, executed, expired"
    });

    await app.close();
  });

  it("serializes mixed wake decisions so only one terminal event wins", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-23T23:59:59.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "@worker_2 prepare a follow-up",
          source: "agent",
          channel_kind: "task",
          visibility: "public",
          mentions: ["worker_2"],
          intent: "task_update_request",
          thread_id: "task:task_1"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_race",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_race",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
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
      now: () => fixedNow,
      ids: createIds()
    });

    const [approveResponse, rejectResponse] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/api/runs/run_1/wake-requests/wake_race/approve",
        payload: { approver_agent_id: "manager_1" }
      }),
      app.inject({
        method: "POST",
        url: "/api/runs/run_1/wake-requests/wake_race/reject",
        payload: {}
      })
    ]);

    expect([approveResponse.statusCode, rejectResponse.statusCode].sort()).toEqual([200, 409]);
    expect(
      [approveResponse.json(), rejectResponse.json()].filter((body) => body.ok === true)
    ).toEqual([{ ok: true }]);
    expect(
      [approveResponse.json(), rejectResponse.json()].filter((body) => body.error)
    ).toEqual([{ error: "wake request is not pending management approval" }]);
    expect(
      events.filter(
        (event) =>
          (event.type === "wake.approved" || event.type === "wake.rejected") &&
          event.wake_id === "wake_race"
      )
    ).toHaveLength(1);

    await app.close();
  });

  it("recovers convert-task-update after wake approval append succeeds but task append fails", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-23T23:59:59.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "manager_1",
        payload: { role: "manager" }
      },
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "@worker_2 prepare a follow-up",
          source: "agent",
          channel_kind: "task",
          visibility: "public",
          mentions: ["worker_2"],
          intent: "task_update_request",
          thread_id: "task:task_1"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval",
          status: "pending_management"
        }
      }
    ];
    let shouldFailTaskAppend = true;

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        if (event.type === "task.proposed" && shouldFailTaskAppend) {
          shouldFailTaskAppend = false;
          throw new Error("append task failed");
        }
        events.push(event);
      },
      now: () => fixedNow,
      ids: createIds()
    });

    const failedResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: {
        approver_agent_id: "manager_1",
        title: "Follow up on worker request",
        owner_paths: ["apps/server/src/http"],
        validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"]
      }
    });

    expect(failedResponse.statusCode).toBe(500);
    expect(failedResponse.json()).toMatchObject({
      error: "Internal Server Error",
      message: "append task failed",
      statusCode: 500
    });

    const retryResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
      payload: {
        approver_agent_id: "manager_1",
        title: "Follow up on worker request",
        owner_paths: ["apps/server/src/http"],
        validation_commands: ["pnpm --filter @aster/server test -- http.test.ts"]
      }
    });

    expect(retryResponse.statusCode).toBe(200);
    expect(retryResponse.json()).toEqual({ ok: true, task_id: "task_followup_1" });
    expect(
      events.filter((event) => event.type === "wake.approved" && event.wake_id === "wake_convert")
    ).toHaveLength(1);
    expect(
      events.filter(
        (event) => event.type === "task.proposed" && event.payload.source_wake_id === "wake_convert"
      )
    ).toHaveLength(1);

    await app.close();
  });

  it("serializes concurrent convert-task-update requests for the same wake", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship HTTP API", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "@worker_2 prepare a follow-up",
          source: "agent",
          channel_kind: "task",
          visibility: "public",
          mentions: ["worker_2"],
          intent: "task_update_request",
          thread_id: "task:task_1"
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "wake.requested",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
          route: "management",
          reason: "group mention requires management approval"
        }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "wake.routed",
        run_id: "run_1",
        task_id: "task_1",
        wake_id: "wake_convert",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
          intent: "task_update_request",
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
      now: () => fixedNow,
      ids: createIds()
    });

    const [firstResponse, secondResponse] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
        payload: { title: "Follow up on worker request" }
      }),
      app.inject({
        method: "POST",
        url: "/api/runs/run_1/wake-requests/wake_convert/convert-task-update",
        payload: { title: "Follow up on worker request" }
      })
    ]);

    expect([firstResponse.statusCode, secondResponse.statusCode]).toEqual([200, 200]);
    expect(firstResponse.json()).toEqual({ ok: true, task_id: "task_followup_1" });
    expect(secondResponse.json()).toEqual({ ok: true, task_id: "task_followup_1" });
    expect(
      events.filter(
        (event) => event.type === "task.proposed" && event.payload.source_wake_id === "wake_convert"
      )
    ).toHaveLength(1);

    await app.close();
  });
});
