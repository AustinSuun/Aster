import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { JsonlEventLog } from "../src/events/event-log";
import { projectEvents } from "../src/events/projector";
import type { AsterEvent } from "../src/events/types";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function createLog() {
  tempDir = await mkdtemp(join(tmpdir(), "aster-events-"));
  return new JsonlEventLog(join(tempDir, "events.jsonl"));
}

describe("JsonlEventLog", () => {
  it("returns an empty list when the log file does not exist", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "aster-events-"));
    const log = new JsonlEventLog(join(tempDir, "missing", "events.jsonl"));

    await expect(log.readAll()).resolves.toEqual([]);
  });

  it("appends and reads events in order", async () => {
    const log = await createLog();
    const event: AsterEvent = {
      ts: "2026-04-24T00:00:00.000Z",
      type: "run.created",
      run_id: "run_1",
      payload: { goal: "add tests", repo_path: "/repo" }
    };

    await log.append(event);
    await log.append({ ...event, type: "run.completed" });

    await expect(log.readAll()).resolves.toEqual([
      event,
      { ...event, type: "run.completed" }
    ]);

    await expect(readFile(join(tempDir!, "events.jsonl"), "utf8")).resolves.toContain("run.created");
  });

  it("serializes concurrent appends in invocation order", async () => {
    const log = await createLog();
    const events: AsterEvent[] = Array.from({ length: 25 }, (_, index) => ({
      ts: `2026-04-24T00:00:${String(index).padStart(2, "0")}.000Z`,
      type: "run.created",
      run_id: `run_${index}`,
      payload: { goal: `goal ${index}`, repo_path: "/repo" }
    }));

    await Promise.all(events.map((event) => log.append(event)));

    await expect(log.readAll()).resolves.toEqual(events);
  });

  it("reports JSON parse errors with log line context", async () => {
    const log = await createLog();
    await log.append({
      ts: "2026-04-24T00:00:00.000Z",
      type: "run.created",
      run_id: "run_1",
      payload: { goal: "valid", repo_path: "/repo" }
    });
    await writeFile(join(tempDir!, "events.jsonl"), "{bad json}\n", { flag: "a" });

    await expect(log.readAll()).rejects.toThrow("events.jsonl line 2");
  });

  it("projects run, task, agent, artifact, and merge state", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship feature", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "edit auth",
          owner_paths: ["src/auth"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        payload: { role: "worker", engine: "codex", status: "running" }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "workspace.ready",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        workspace_id: "ws_1",
        payload: { kind: "git-worktree", root_path: "/repo/.aster/ws_1" }
      },
      {
        ts: "2026-04-24T00:00:04.000Z",
        type: "artifact.submitted",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        artifact_id: "artifact_1",
        payload: {
          diff_path: "artifacts/a.diff",
          summary_path: "artifacts/summary.md",
          verification_status: "passed"
        }
      },
      {
        ts: "2026-04-24T00:00:05.000Z",
        type: "merge.applied",
        run_id: "run_1",
        task_id: "task_1",
        artifact_id: "artifact_1",
        decision_id: "merge_1",
        payload: { decision: "apply", reason: "verification passed" }
      }
    ];

    const state = projectEvents(events);

    expect(state.runs["run_1"].status).toBe("running");
    expect(state.tasks["task_1"].owner_paths).toEqual(["src/auth"]);
    expect(state.agents["worker_1"].role).toBe("worker");
    expect(state.workspaces["ws_1"].kind).toBe("git-worktree");
    expect(state.artifacts["artifact_1"].verification_status).toBe("passed");
    expect(state.mergeDecisions["merge_1"].decision).toBe("apply");
  });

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

  it("uses safe chat wake defaults for missing and invalid enum payload values", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        message_id: "msg_invalid_source",
        payload: {
          content: "invalid source",
          source: "bot",
          thread_id: "run:run_1"
        }
      },
      {
        ts: "2026-04-27T00:00:01.000Z",
        type: "message.appended",
        run_id: "run_1",
        message_id: "msg_missing_source",
        payload: {
          content: "missing source",
          thread_id: "run:run_1"
        }
      },
      {
        ts: "2026-04-27T00:00:02.000Z",
        type: "wake.requested",
        run_id: "run_1",
        wake_id: "wake_invalid_route",
        payload: {
          source_message_id: "msg_invalid_source",
          source_channel_kind: "run",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "direct",
          reason: "invalid route"
        }
      },
      {
        ts: "2026-04-27T00:00:03.000Z",
        type: "wake.requested",
        run_id: "run_1",
        wake_id: "wake_missing_route",
        payload: {
          source_message_id: "msg_missing_source",
          source_channel_kind: "run",
          target_agent_id: "worker_b",
          intent: "collaborate",
          reason: "missing route"
        }
      }
    ];

    const state = projectEvents(events);

    expect(state.messages["msg_invalid_source"].source).toBe("user");
    expect(state.messages["msg_missing_source"].source).toBe("user");
    expect(state.wakeRequests["wake_invalid_route"].route).toBe("management");
    expect(state.wakeRequests["wake_missing_route"].route).toBe("management");
  });

  it("derives merge decisions from event type instead of payload", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "merge.rejected",
        run_id: "run_1",
        task_id: "task_1",
        artifact_id: "artifact_1",
        decision_id: "merge_1",
        payload: { decision: "apply", reason: "unsafe patch" }
      }
    ];

    const state = projectEvents(events);

    expect(state.mergeDecisions["merge_1"].decision).toBe("reject");
  });

  it("uses safe defaults for invalid enum payload values", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        agent_id: "agent_1",
        payload: { role: "admin" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "workspace.ready",
        run_id: "run_1",
        workspace_id: "workspace_1",
        payload: { kind: "network-share", root_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "artifact.submitted",
        run_id: "run_1",
        task_id: "task_1",
        artifact_id: "artifact_1",
        payload: {
          diff_path: "artifact.diff",
          summary_path: "summary.md",
          verification_status: "unknown"
        }
      }
    ];

    const state = projectEvents(events);

    expect(state.agents["agent_1"].role).toBe("worker");
    expect(state.workspaces["workspace_1"].kind).toBe("temp-copy");
    expect(state.artifacts["artifact_1"].verification_status).toBe("not_run");
  });

  it("projects resumed agents as running whether or not they were previously spawned", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_existing",
        payload: { role: "reviewer" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "agent.closed",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_existing",
        payload: {}
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.resumed",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_existing",
        payload: { role: "reviewer" }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "agent.resumed",
        run_id: "run_2",
        task_id: "task_2",
        agent_id: "worker_new",
        payload: { role: "planner" }
      }
    ];

    const state = projectEvents(events);

    expect(state.agents["worker_existing"]).toMatchObject({
      id: "worker_existing",
      run_id: "run_1",
      task_id: "task_1",
      role: "reviewer",
      engine: "codex",
      status: "running",
      updated_at: "2026-04-24T00:00:02.000Z"
    });
    expect(state.agents["worker_new"]).toMatchObject({
      id: "worker_new",
      run_id: "run_2",
      task_id: "task_2",
      role: "planner",
      engine: "codex",
      status: "running",
      updated_at: "2026-04-24T00:00:03.000Z"
    });
  });

  it("projects manager agents as manager role", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "manager_1",
        payload: { role: "manager" }
      }
    ];

    const state = projectEvents(events);

    expect(state.agents["manager_1"]).toMatchObject({
      id: "manager_1",
      run_id: "run_1",
      task_id: "task_1",
      role: "manager",
      engine: "codex",
      status: "running",
      updated_at: "2026-04-24T00:00:00.000Z"
    });
  });
});
