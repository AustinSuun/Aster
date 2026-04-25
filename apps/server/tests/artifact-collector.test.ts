import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArtifactCollector } from "../src/artifacts/artifact-collector";
import type { RunCommand } from "../src/workspaces/workspace-manager";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function createTempDir() {
  tempDir = await mkdtemp(join(tmpdir(), "aster-artifacts-"));
  return tempDir;
}

describe("ArtifactCollector", () => {
  it("writes diff and summary files for a task artifact", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const collector = new ArtifactCollector({
      artifactsRoot: join(root, "artifacts"),
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "diff --git a/a.ts b/a.ts\n", stderr: "", exitCode: 0 };
      }
    });

    const artifact = await collector.collect({
      runId: "run_1",
      taskId: "task_1",
      agentId: "worker_1",
      workspaceRoot: join(root, "workspace"),
      summary: "Changed auth tests",
      verificationStatus: "passed"
    });

    expect(artifact.id).toBe("task_1-worker_1");
    expect(commands[0]).toEqual(["git", "-C", join(root, "workspace"), "diff"]);
    expect(artifact.diffPath).toBe(join(root, "artifacts", "run_1", "task_1", "patch.diff"));
    expect(artifact.summaryPath).toBe(join(root, "artifacts", "run_1", "task_1", "summary.md"));
    await expect(readFile(artifact.diffPath, "utf8")).resolves.toContain("diff --git");
    await expect(readFile(artifact.summaryPath, "utf8")).resolves.toBe("Changed auth tests");
    expect(artifact.verificationStatus).toBe("passed");
  });

  it("throws with git output when diff collection fails", async () => {
    const root = await createTempDir();
    const collector = new ArtifactCollector({
      artifactsRoot: join(root, "artifacts"),
      runCommand: async () => ({ stdout: "not a repo", stderr: "fatal: bad revision", exitCode: 128 })
    });

    await expect(
      collector.collect({
        runId: "run_1",
        taskId: "task_1",
        agentId: "worker_1",
        workspaceRoot: join(root, "workspace"),
        summary: "Changed auth tests",
        verificationStatus: "failed"
      })
    ).rejects.toThrow("fatal: bad revision");
  });

  it("rejects unsafe ids before creating artifacts or running git", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const artifactsRoot = join(root, "artifacts");
    const collector = new ArtifactCollector({
      artifactsRoot,
      runCommand: (async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }) satisfies RunCommand
    });

    await expect(
      collector.collect({
        runId: "../run_1",
        taskId: "task_1",
        agentId: "worker_1",
        workspaceRoot: join(root, "workspace"),
        summary: "Changed auth tests",
        verificationStatus: "not_run"
      })
    ).rejects.toThrow("invalid artifact id");
    await expect(
      collector.collect({
        runId: "run_1",
        taskId: "../task_1",
        agentId: "worker_1",
        workspaceRoot: join(root, "workspace"),
        summary: "Changed auth tests",
        verificationStatus: "not_run"
      })
    ).rejects.toThrow("invalid artifact id");
    await expect(
      collector.collect({
        runId: "run_1",
        taskId: "task_1",
        agentId: "../worker_1",
        workspaceRoot: join(root, "workspace"),
        summary: "Changed auth tests",
        verificationStatus: "not_run"
      })
    ).rejects.toThrow("invalid artifact id");

    expect(commands).toEqual([]);
    await expect(stat(artifactsRoot)).rejects.toThrow();
  });
});
