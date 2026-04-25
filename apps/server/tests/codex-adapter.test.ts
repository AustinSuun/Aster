import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CodexAdapter } from "../src/engines/codex-adapter";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createRoots() {
  const root = await mkdtemp(join(tmpdir(), "aster-codex-"));
  tempDirs.push(root);
  const workspaceRoot = join(root, "workspace");
  const sharedRoot = join(root, "shared");
  await mkdir(workspaceRoot, { recursive: true });
  await mkdir(sharedRoot, { recursive: true });
  return { root, workspaceRoot, sharedRoot };
}

describe("CodexAdapter", () => {
  it("starts codex exec with workspace, sandbox, writable roots, and prompt", async () => {
    const { workspaceRoot, sharedRoot } = await createRoots();
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    const session = await adapter.startSession({
      role: "worker",
      workspaceRoot,
      writableRoots: [workspaceRoot, sharedRoot],
      approvalPolicy: "conservative",
      sandboxMode: "workspace-write",
      initialPrompt: "Edit auth tests"
    });

    expect(session.id).toMatch(/^codex_/);
    expect(calls[0].command).toBe("codex");
    expect(calls[0].args).toEqual([
      "exec",
      "--json",
      "-C",
      workspaceRoot,
      "--sandbox",
      "workspace-write",
      "-c",
      "approval_policy=\"on-request\"",
      "--add-dir",
      sharedRoot,
      "-"
    ]);
    expect(calls[0].input).toContain("Role: worker");
    expect(calls[0].input).toContain("Edit auth tests");
    expect(session.finalMessage).toBe("done");
  });

  it("uses explicit never approval policy for auto low risk sessions", async () => {
    const { workspaceRoot, sharedRoot } = await createRoots();
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    await adapter.startSession({
      role: "worker",
      workspaceRoot,
      writableRoots: [workspaceRoot, sharedRoot, join(sharedRoot, ".")],
      approvalPolicy: "auto-low-risk",
      sandboxMode: "workspace-write",
      initialPrompt: "Edit auth tests"
    });

    expect(calls[0].args).toEqual([
      "exec",
      "--json",
      "-C",
      workspaceRoot,
      "--sandbox",
      "workspace-write",
      "-c",
      "approval_policy=\"never\"",
      "--add-dir",
      sharedRoot,
      "-"
    ]);
  });

  it("maps tiered approval to an explicit Codex approval policy", async () => {
    const { workspaceRoot } = await createRoots();
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    await adapter.startSession({
      role: "worker",
      workspaceRoot,
      writableRoots: [workspaceRoot],
      approvalPolicy: "tiered",
      sandboxMode: "workspace-write",
      initialPrompt: "Edit auth tests"
    });

    expect(calls[0].args).toContain("approval_policy=\"on-request\"");
  });

  it("rejects unknown runtime approval policies before spawning Codex", async () => {
    const { workspaceRoot } = await createRoots();
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    await expect(
      adapter.startSession({
        role: "worker",
        workspaceRoot,
        writableRoots: [workspaceRoot],
        approvalPolicy: "invalid-policy" as never,
        sandboxMode: "workspace-write",
        initialPrompt: "Edit auth tests"
      })
    ).rejects.toThrow("Unsupported approval policy");
    expect(calls).toEqual([]);
  });

  it("can skip Codex git repository checks for temporary copy workspaces", async () => {
    const { workspaceRoot } = await createRoots();
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    await adapter.startSession({
      role: "worker",
      workspaceRoot,
      writableRoots: [workspaceRoot],
      approvalPolicy: "conservative",
      sandboxMode: "workspace-write",
      initialPrompt: "Edit docs",
      skipGitRepoCheck: true
    });

    expect(calls[0].args).toContain("--skip-git-repo-check");
  });

  it("rejects relative and broad writable roots before spawning Codex", async () => {
    const { root, workspaceRoot } = await createRoots();
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    await expect(
      adapter.startSession({
        role: "worker",
        workspaceRoot,
        writableRoots: [workspaceRoot, "relative/path"],
        approvalPolicy: "conservative",
        sandboxMode: "workspace-write",
        initialPrompt: "Edit auth tests"
      })
    ).rejects.toThrow("writableRoots must be absolute");
    await expect(
      adapter.startSession({
        role: "worker",
        workspaceRoot,
        writableRoots: [root],
        approvalPolicy: "conservative",
        sandboxMode: "workspace-write",
        initialPrompt: "Edit auth tests"
      })
    ).rejects.toThrow("writableRoots cannot be an ancestor");
    expect(calls).toEqual([]);
  });

  it("includes stdout and stderr when Codex exits unsuccessfully", async () => {
    const { workspaceRoot } = await createRoots();
    const adapter = new CodexAdapter({
      runCommand: async () => ({
        stdout: "{\"type\":\"turn.failed\",\"error\":{\"message\":\"model failed\"}}\n",
        stderr: "transport failed",
        exitCode: 1
      })
    });

    const rejection = expect(
      adapter.startSession({
        role: "worker",
        workspaceRoot,
        writableRoots: [workspaceRoot],
        approvalPolicy: "conservative",
        sandboxMode: "workspace-write",
        initialPrompt: "Edit auth tests"
      })
    ).rejects;

    await rejection.toThrow("stdout:");
    await rejection.toThrow("stderr:");
  });

  it("parses the latest agent message and turn failures from JSONL output", async () => {
    const { workspaceRoot } = await createRoots();
    const adapter = new CodexAdapter({
      runCommand: async () => ({
        stdout: [
          "{\"type\":\"agent_message\",\"message\":\"first\"}",
          "not json",
          "{\"type\":\"turn.completed\"}",
          "{\"type\":\"agent_message\",\"message\":\"final\"}"
        ].join("\n"),
        stderr: "",
        exitCode: 0
      })
    });

    const session = await adapter.startSession({
      role: "worker",
      workspaceRoot,
      writableRoots: [workspaceRoot],
      approvalPolicy: "conservative",
      sandboxMode: "workspace-write",
      initialPrompt: "Edit auth tests"
    });

    expect(session.finalMessage).toBe("final");

    const failedAdapter = new CodexAdapter({
      runCommand: async () => ({
        stdout: "{\"type\":\"turn.failed\",\"error\":{\"message\":\"validation failed\"}}\n",
        stderr: "",
        exitCode: 0
      })
    });
    await expect(
      failedAdapter.startSession({
        role: "worker",
        workspaceRoot,
        writableRoots: [workspaceRoot],
        approvalPolicy: "conservative",
        sandboxMode: "workspace-write",
        initialPrompt: "Edit auth tests"
      })
    ).rejects.toThrow("validation failed");
  });
});
