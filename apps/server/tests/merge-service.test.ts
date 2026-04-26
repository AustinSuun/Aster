import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MergeService } from "../src/merge/merge-service";
import type { RunCommand } from "../src/workspaces/workspace-manager";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function createTempDir() {
  tempDir = await mkdtemp(join(tmpdir(), "aster-merge-"));
  return tempDir;
}

describe("MergeService", () => {
  it("applies a patch and runs validation commands in the repository", async () => {
    const root = await createTempDir();
    const patchPath = join(root, "patch.diff");
    await writeFile(patchPath, "diff content");
    const commands: Array<[string, string[], string | undefined]> = [];
    const service = new MergeService({
      repoPath: root,
      runCommand: async (command, args, cwd) => {
        commands.push([command, args, cwd]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }
    });

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath,
      validationCommands: ["pnpm test", "pnpm lint"]
    });

    expect(decision).toEqual({
      artifactId: "artifact_1",
      decision: "apply",
      reason: "artifact applied and verification passed"
    });
    expect(commands).toEqual([
      ["git", ["-C", root, "apply", patchPath], undefined],
      ["pnpm", ["test"], root],
      ["pnpm", ["lint"], root]
    ]);
  });

  it("splits validation commands on whitespace without invoking a shell", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const service = new MergeService({
      repoPath: root,
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }
    });

    await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath: join(root, "patch.diff"),
      validationCommands: ["  pnpm   --filter   @aster/server   test  "]
    });

    expect(commands).toEqual([
      ["git", "-C", root, "apply", join(root, "patch.diff")],
      ["pnpm", "--filter", "@aster/server", "test"]
    ]);
  });

  it("rejects an artifact when patch application fails with command output", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const service = new MergeService({
      repoPath: root,
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        return {
          stdout: command === "git" ? "patch stdout" : "",
          stderr: command === "git" ? "patch failed" : "",
          exitCode: command === "git" ? 1 : 0
        };
      }
    });

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath: join(root, "patch.diff"),
      validationCommands: ["pnpm test"]
    });

    expect(decision).toEqual({
      artifactId: "artifact_1",
      decision: "reject",
      reason: "patch failed\npatch stdout"
    });
    expect(commands).toEqual([["git", "-C", root, "apply", join(root, "patch.diff")]]);
  });

  it("redispatches an artifact when validation fails", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const service = new MergeService({
      repoPath: root,
      runCommand: async (command, args, cwd) => {
        commands.push([command, ...args, ...(cwd ? [`cwd:${cwd}`] : [])]);
        return {
          stdout: command === "pnpm" ? "test stdout" : "",
          stderr: command === "pnpm" ? "test failed" : "",
          exitCode: command === "pnpm" ? 1 : 0
        };
      }
    });
    const patchPath = join(root, "patch.diff");

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath,
      validationCommands: ["pnpm test"]
    });

    expect(decision).toEqual({
      artifactId: "artifact_1",
      decision: "redispatch",
      reason: "test failed\ntest stdout"
    });
    expect(commands).toEqual([
      ["git", "-C", root, "apply", patchPath],
      ["pnpm", "test", `cwd:${root}`],
      ["git", "-C", root, "apply", "-R", patchPath]
    ]);
  });

  it("includes rollback output when validation fails and patch rollback fails", async () => {
    const root = await createTempDir();
    const patchPath = join(root, "patch.diff");
    const service = new MergeService({
      repoPath: root,
      runCommand: async (command, args) => {
        if (command === "pnpm") {
          return { stdout: "", stderr: "test failed", exitCode: 1 };
        }
        if (args.includes("-R")) {
          return { stdout: "rollback stdout", stderr: "rollback failed", exitCode: 1 };
        }
        return { stdout: "", stderr: "", exitCode: 0 };
      }
    });

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath,
      validationCommands: ["pnpm test"]
    });

    expect(decision).toEqual({
      artifactId: "artifact_1",
      decision: "redispatch",
      reason: "test failed\nrollback failed:\nrollback failed\nrollback stdout"
    });
  });

  it("rejects empty validation commands before applying the patch", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const service = new MergeService({
      repoPath: root,
      runCommand: (async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }) satisfies RunCommand
    });

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath: join(root, "patch.diff"),
      validationCommands: ["pnpm test", "   "]
    });

    expect(decision).toEqual({
      artifactId: "artifact_1",
      decision: "reject",
      reason: "empty validation command"
    });
    expect(commands).toEqual([]);
  });

  it("returns a reject decision for unsafe artifact ids before applying the patch", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const service = new MergeService({
      repoPath: root,
      runCommand: (async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }) satisfies RunCommand
    });

    const decision = await service.applyArtifact({
      artifactId: "../artifact_1",
      patchPath: join(root, "patch.diff"),
      validationCommands: ["pnpm test"]
    });

    expect(decision).toEqual({
      artifactId: "../artifact_1",
      decision: "reject",
      reason: "invalid artifact id: ../artifact_1"
    });
    expect(commands).toEqual([]);
  });
});
