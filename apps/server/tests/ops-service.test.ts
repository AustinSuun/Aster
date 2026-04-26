import { describe, expect, it } from "vitest";
import { projectEvents } from "../src/events/projector";
import type { AsterEvent } from "../src/events/types";
import { OpsService } from "../src/orchestration/ops-service";

describe("OpsService", () => {
  it("appends canonical events for run, task, worker dispatch, and artifact submission", async () => {
    const events: AsterEvent[] = [];
    const timestamps = [
      "2026-04-24T00:00:00.000Z",
      "2026-04-24T00:00:01.000Z",
      "2026-04-24T00:00:02.000Z",
      "2026-04-24T00:00:03.000Z",
      "2026-04-24T00:00:04.000Z",
      "2026-04-24T00:00:05.000Z"
    ];
    const service = new OpsService({
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => timestamps[events.length],
      ids: {
        run: () => "run_1",
        task: () => "task_1",
        agent: () => "worker_1",
        workspace: () => "ws_1",
        artifact: () => "artifact_1"
      }
    });

    const runId = await service.createRun({
      goal: "add auth tests",
      repoPath: "/repo"
    });
    const taskId = await service.proposeTask({
      runId,
      title: "edit auth tests",
      ownerPaths: ["tests/auth"],
      validationCommands: ["pnpm test auth"]
    });
    const agentId = await service.dispatchWorker({
      runId,
      taskId,
      workspaceRoot: "/repo/.aster/ws_1"
    });
    await service.submitArtifact({
      runId,
      taskId,
      agentId,
      artifactId: "artifact_1",
      diffPath: "artifacts/patch.diff",
      summaryPath: "artifacts/summary.md",
      verificationStatus: "passed"
    });

    expect(runId).toBe("run_1");
    expect(taskId).toBe("task_1");
    expect(agentId).toBe("worker_1");
    expect(events).toEqual([
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "add auth tests", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "edit auth tests",
          owner_paths: ["tests/auth"],
          validation_commands: ["pnpm test auth"]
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
        type: "task.dispatched",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        workspace_id: "ws_1",
        payload: {}
      },
      {
        ts: "2026-04-24T00:00:05.000Z",
        type: "artifact.submitted",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        artifact_id: "artifact_1",
        payload: {
          diff_path: "artifacts/patch.diff",
          summary_path: "artifacts/summary.md",
          verification_status: "passed"
        }
      }
    ]);

    expect(projectEvents(events)).toMatchObject({
      runs: {
        run_1: {
          goal: "add auth tests",
          repo_path: "/repo",
          status: "running"
        }
      },
      tasks: {
        task_1: {
          run_id: "run_1",
          title: "edit auth tests",
          status: "dispatched",
          owner_paths: ["tests/auth"],
          validation_commands: ["pnpm test auth"]
        }
      },
      agents: {
        worker_1: {
          run_id: "run_1",
          task_id: "task_1",
          role: "worker",
          engine: "codex",
          status: "running"
        }
      },
      workspaces: {
        ws_1: {
          run_id: "run_1",
          task_id: "task_1",
          agent_id: "worker_1",
          kind: "git-worktree",
          root_path: "/repo/.aster/ws_1"
        }
      },
      artifacts: {
        artifact_1: {
          run_id: "run_1",
          task_id: "task_1",
          agent_id: "worker_1",
          diff_path: "artifacts/patch.diff",
          summary_path: "artifacts/summary.md",
          verification_status: "passed"
        }
      }
    });
  });
});
