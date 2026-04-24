import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceManager } from "../src/workspaces/workspace-manager";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function createTempDir() {
  tempDir = await mkdtemp(join(tmpdir(), "aster-workspaces-"));
  return tempDir;
}

describe("WorkspaceManager", () => {
  it("creates deterministic worktree metadata with an injectable command runner", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const manager = new WorkspaceManager({
      workspacesRoot: join(root, ".aster", "workspaces"),
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }
    });

    const workspace = await manager.createGitWorktree({
      repoPath: root,
      runId: "run_1",
      taskId: "task_1"
    });

    expect(workspace.kind).toBe("git-worktree");
    expect(workspace.rootPath).toContain("run_1-task_1");
    expect(commands[0]).toEqual(["git", "-C", root, "worktree", "add", workspace.rootPath, "-b", "aster/run_1/task_1"]);
  });

  it("creates a temporary copy workspace", async () => {
    const root = await createTempDir();
    await writeFile(join(root, "README.md"), "hello");
    const manager = new WorkspaceManager({
      workspacesRoot: join(root, ".aster", "workspaces"),
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    const workspace = await manager.createTempCopy({
      sourcePath: root,
      runId: "run_1",
      taskId: "task_docs"
    });

    expect(workspace.kind).toBe("temp-copy");
    await expect(readFile(join(workspace.rootPath, "README.md"), "utf8")).resolves.toBe("hello");
  });
});
