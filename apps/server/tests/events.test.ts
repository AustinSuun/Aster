import { mkdtemp, readFile, rm } from "node:fs/promises";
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
});
