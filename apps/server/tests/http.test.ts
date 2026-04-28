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
        task_id: "task_1",
        agent_id: "worker_1",
        content: "focus on tests",
        source: "manager",
        channel_kind: "task",
        intent: "task_update_request",
        visibility: "management"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, message_id: "msg_1", wake_ids: [] });
    expect(events).toEqual([
      {
        ts: fixedNow,
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        message_id: "msg_1",
        payload: {
          content: "focus on tests",
          source: "manager",
          channel_kind: "task",
          visibility: "management",
          mentions: [],
          intent: "task_update_request",
          thread_id: "task:task_1"
        }
      }
    ]);

    await app.close();
  });

  it("lists channels, messages, and wake requests, and handles wake actions", async () => {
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
        wake_id: "wake_1",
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
        wake_id: "wake_1",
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
    expect(wakesResponse.json()).toEqual([
      {
        id: "wake_1",
        run_id: "run_1",
        task_id: "task_1",
        source_message_id: "msg_1",
        source_channel_kind: "task",
        source_agent_id: "planner",
        target_agent_id: "worker_2",
        intent: "task_update_request",
        route: "management",
        reason: "group mention requires management approval",
        status: "pending_management",
        updated_at: "2026-04-24T00:00:03.000Z"
      }
    ]);

    const rejectResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/reject",
      payload: {}
    });
    expect(rejectResponse.statusCode).toBe(200);
    expect(rejectResponse.json()).toEqual({ ok: true });
    expect(events.at(-1)).toEqual({
      ts: fixedNow,
      type: "wake.rejected",
      run_id: "run_1",
      task_id: "task_1",
      wake_id: "wake_1",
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
      url: "/api/runs/run_1/wake-requests/wake_1/approve",
      payload: { approver_agent_id: "manager_1" }
    });
    expect(approveResponse.statusCode).toBe(200);
    expect(approveResponse.json()).toEqual({ ok: true });
    expect(events.at(-1)).toEqual({
      ts: fixedNow,
      type: "wake.approved",
      run_id: "run_1",
      task_id: "task_1",
      wake_id: "wake_1",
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

    const convertResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/convert-task-update",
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
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          source_agent_id: "planner",
          target_agent_id: "worker_2",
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
          source_wake_id: "wake_1",
          source_message_id: "msg_1"
        }
      }
    ]);

    const missingTitleResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/convert-task-update",
      payload: {}
    });
    expect(missingTitleResponse.statusCode).toBe(400);
    expect(missingTitleResponse.json()).toEqual({ error: "title must be a string" });

    const nonStringTitleResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/wake-requests/wake_1/convert-task-update",
      payload: { title: 42 }
    });
    expect(nonStringTitleResponse.statusCode).toBe(400);
    expect(nonStringTitleResponse.json()).toEqual({ error: "title must be a string" });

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
});
