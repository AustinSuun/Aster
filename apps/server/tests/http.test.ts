import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { AsterEvent } from "../src/events/types";
import { registerRoutes } from "../src/http/routes";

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
      now: () => "2026-04-24T00:01:00.000Z"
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

  it("appends user messages with run, task, agent, and payload fields", async () => {
    const app = Fastify();
    const events: AsterEvent[] = [];

    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => "2026-04-24T00:01:00.000Z"
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: {
        task_id: "task_1",
        agent_id: "worker_1",
        content: "focus on tests"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:01:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        payload: { content: "focus on tests", source: "user" }
      }
    ]);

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
      now: () => "2026-04-24T00:01:00.000Z"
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
