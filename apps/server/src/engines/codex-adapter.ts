import { nanoid } from "nanoid";
import type { CommandRunner, EngineAdapter, SessionHandle, StartSessionInput } from "./types";

export class CodexAdapter implements EngineAdapter {
  constructor(private readonly options: { runCommand: CommandRunner }) {}

  async startSession(input: StartSessionInput): Promise<SessionHandle> {
    const prompt = [`Role: ${input.role}`, "", input.initialPrompt].join("\n");
    const result = await this.options.runCommand(
      "codex",
      codexExecArgs(input),
      { cwd: input.workspaceRoot, input: prompt }
    );

    if (result.exitCode !== 0) {
      throw new Error(`codex exec failed: ${result.stderr || result.stdout}`);
    }

    return {
      id: `codex_${nanoid(10)}`,
      role: input.role,
      finalMessage: parseFinalMessage(result.stdout),
      rawOutput: result.stdout
    };
  }
}

function codexExecArgs(input: StartSessionInput): string[] {
  const args = ["exec", "--json", "-C", input.workspaceRoot, "--sandbox", input.sandboxMode];
  const extraWritableRoots = [...new Set(input.writableRoots.filter((root) => root !== input.workspaceRoot))];

  for (const root of extraWritableRoots) {
    args.push("--add-dir", root);
  }

  if (input.approvalPolicy === "auto-low-risk") {
    args.push("--full-auto");
  }

  args.push("-");
  return args;
}

function parseFinalMessage(stdout: string): string {
  const lines = stdout.split("\n").filter(Boolean);
  for (const line of lines.reverse()) {
    try {
      const event = JSON.parse(line) as { type?: string; message?: string };
      if (event.type === "agent_message" && typeof event.message === "string") {
        return event.message;
      }
    } catch {
      continue;
    }
  }
  return stdout.trim();
}
