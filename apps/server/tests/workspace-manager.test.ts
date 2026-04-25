import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("excludes repository metadata and cleans staging directories from temporary copies", async () => {
    const root = await createTempDir();
    await mkdir(join(root, ".git"), { recursive: true });
    await mkdir(join(root, ".aster", "cache"), { recursive: true });
    await mkdir(join(root, "..workspace"), { recursive: true });
    await writeFile(join(root, "README.md"), "hello");
    await writeFile(join(root, ".git", "HEAD"), "ref: refs/heads/main");
    await writeFile(join(root, ".aster", "cache", "state.json"), "{}");
    await writeFile(join(root, "..workspace", "note.md"), "valid child");
    const manager = new WorkspaceManager({
      workspacesRoot: join(root, ".aster", "workspaces"),
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    const workspace = await manager.createTempCopy({
      sourcePath: root,
      runId: "run_1",
      taskId: "task_docs"
    });

    await expect(readFile(join(workspace.rootPath, "README.md"), "utf8")).resolves.toBe("hello");
    await expect(readFile(join(workspace.rootPath, "..workspace", "note.md"), "utf8")).resolves.toBe("valid child");
    await expect(readFile(join(workspace.rootPath, ".git", "HEAD"), "utf8")).rejects.toThrow();
    await expect(readFile(join(workspace.rootPath, ".aster", "cache", "state.json"), "utf8")).rejects.toThrow();
    const sourceParentEntries = await readdir(dirname(root));
    expect(sourceParentEntries.filter((entry) => entry.startsWith(".aster-copy-run_1-task_docs-"))).toEqual([]);
  });

  it("rejects an existing temporary copy destination instead of merging stale files", async () => {
    const root = await createTempDir();
    const workspacesRoot = join(root, "..workspaces");
    const destination = join(workspacesRoot, "run_1-task_docs");
    await mkdir(destination, { recursive: true });
    await writeFile(join(destination, "stale.txt"), "old");
    await writeFile(join(root, "README.md"), "hello");
    const manager = new WorkspaceManager({
      workspacesRoot,
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    await expect(
      manager.createTempCopy({
        sourcePath: root,
        runId: "run_1",
        taskId: "task_docs"
      })
    ).rejects.toThrow("workspace already exists");

    await expect(readFile(join(destination, "stale.txt"), "utf8")).resolves.toBe("old");
    await expect(readFile(join(destination, "README.md"), "utf8")).rejects.toThrow();
  });

  it("does not delete the final workspace path when staged rename fails", async () => {
    const removedPaths: string[] = [];
    await vi.resetModules();
    vi.doMock("node:fs/promises", () => ({
      cp: async () => undefined,
      lstat: async () => {
        const error = new Error("missing") as NodeJS.ErrnoException;
        error.code = "ENOENT";
        throw error;
      },
      mkdir: async () => undefined,
      mkdtemp: async () => "/repo/.aster-copy-run_1-task_docs-staging",
      readdir: async () => [{ name: "README.md" }],
      rename: async () => {
        throw new Error("rename failed");
      },
      rm: async (path: string) => {
        removedPaths.push(path);
      }
    }));
    const { WorkspaceManager: MockedWorkspaceManager } = await import("../src/workspaces/workspace-manager");
    const manager = new MockedWorkspaceManager({
      workspacesRoot: "/repo/.aster/workspaces",
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    try {
      await expect(
        manager.createTempCopy({
          sourcePath: "/repo",
          runId: "run_1",
          taskId: "task_docs"
        })
      ).rejects.toThrow("rename failed");

      expect(removedPaths).toEqual([
        "/repo/.aster-copy-run_1-task_docs-staging",
        "/repo/.aster/workspaces/run_1-task_docs.lock"
      ]);
      expect(removedPaths).not.toContain("/repo/.aster/workspaces/run_1-task_docs");
    } finally {
      vi.doUnmock("node:fs/promises");
      await vi.resetModules();
    }
  });

  it("rejects a temporary copy destination that is already being created", async () => {
    const copiedPaths: string[] = [];
    await vi.resetModules();
    vi.doMock("node:fs/promises", () => ({
      cp: async (_source: string, target: string) => {
        copiedPaths.push(target);
      },
      lstat: async () => {
        const error = new Error("missing") as NodeJS.ErrnoException;
        error.code = "ENOENT";
        throw error;
      },
      mkdir: async (path: string) => {
        if (path === "/repo/.aster/workspaces/run_1-task_docs.lock") {
          const error = new Error("lock exists") as NodeJS.ErrnoException;
          error.code = "EEXIST";
          throw error;
        }
      },
      mkdtemp: async () => "/repo/.aster-copy-run_1-task_docs-staging",
      readdir: async () => [{ name: "README.md" }],
      rename: async () => undefined,
      rm: async () => undefined
    }));
    const { WorkspaceManager: MockedWorkspaceManager } = await import("../src/workspaces/workspace-manager");
    const manager = new MockedWorkspaceManager({
      workspacesRoot: "/repo/.aster/workspaces",
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    try {
      await expect(
        manager.createTempCopy({
          sourcePath: "/repo",
          runId: "run_1",
          taskId: "task_docs"
        })
      ).rejects.toThrow("workspace already exists");

      expect(copiedPaths).toEqual([]);
    } finally {
      vi.doUnmock("node:fs/promises");
      await vi.resetModules();
    }
  });

  it("stages nested temporary copies inside the workspaces root", async () => {
    const copiedPaths: Array<[string, string]> = [];
    const mkdirPaths: string[] = [];
    const mkdtempPrefixes: string[] = [];
    await vi.resetModules();
    vi.doMock("node:fs/promises", () => ({
      cp: async (source: string, target: string) => {
        copiedPaths.push([source, target]);
      },
      lstat: async () => {
        const error = new Error("missing") as NodeJS.ErrnoException;
        error.code = "ENOENT";
        throw error;
      },
      mkdir: async (path: string) => {
        mkdirPaths.push(path);
        if (path === "/parent") {
          const error = new Error("parent is not writable") as NodeJS.ErrnoException;
          error.code = "EACCES";
          throw error;
        }
      },
      mkdtemp: async (prefix: string) => {
        mkdtempPrefixes.push(prefix);
        return "/parent/repo/.aster/workspaces/.aster-copy-run_1-task_docs-staging";
      },
      readdir: async () => [{ name: "README.md" }, { name: ".git" }, { name: ".aster" }, { name: "src" }],
      rename: async () => undefined,
      rm: async () => undefined
    }));
    const { WorkspaceManager: MockedWorkspaceManager } = await import("../src/workspaces/workspace-manager");
    const manager = new MockedWorkspaceManager({
      workspacesRoot: "/parent/repo/.aster/workspaces",
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    try {
      await expect(
        manager.createTempCopy({
          sourcePath: "/parent/repo",
          runId: "run_1",
          taskId: "task_docs"
        })
      ).resolves.toEqual({
        id: "run_1-task_docs",
        kind: "temp-copy",
        rootPath: "/parent/repo/.aster/workspaces/run_1-task_docs"
      });

      expect(mkdirPaths).not.toContain("/parent");
      expect(mkdtempPrefixes).toEqual(["/parent/repo/.aster/workspaces/.aster-copy-run_1-task_docs-"]);
      expect(copiedPaths).toEqual([
        ["/parent/repo/README.md", "/parent/repo/.aster/workspaces/.aster-copy-run_1-task_docs-staging/README.md"],
        ["/parent/repo/src", "/parent/repo/.aster/workspaces/.aster-copy-run_1-task_docs-staging/src"]
      ]);
    } finally {
      vi.doUnmock("node:fs/promises");
      await vi.resetModules();
    }
  });
});
