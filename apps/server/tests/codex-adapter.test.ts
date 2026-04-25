import { describe, expect, it } from "vitest";
import { CodexAdapter } from "../src/engines/codex-adapter";

describe("CodexAdapter", () => {
  it("starts codex exec with workspace, sandbox, approval policy, and prompt", async () => {
    const calls: Array<{ command: string; args: string[]; input?: string }> = [];
    const adapter = new CodexAdapter({
      runCommand: async (command, args, options) => {
        calls.push({ command, args, input: options?.input });
        return { stdout: "{\"type\":\"agent_message\",\"message\":\"done\"}\n", stderr: "", exitCode: 0 };
      }
    });

    const session = await adapter.startSession({
      role: "worker",
      workspaceRoot: "/repo/ws",
      writableRoots: ["/repo/ws"],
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
      "/repo/ws",
      "--sandbox",
      "workspace-write",
      "--ask-for-approval",
      "on-request",
      "-"
    ]);
    expect(calls[0].input).toContain("Role: worker");
    expect(calls[0].input).toContain("Edit auth tests");
    expect(session.finalMessage).toBe("done");
  });
});
