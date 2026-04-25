import { nanoid } from "nanoid";
import type { CommandRunner, EngineAdapter, SessionHandle, StartSessionInput } from "./types";

export class CodexAdapter implements EngineAdapter {
  constructor(private readonly options: { runCommand: CommandRunner }) {}

  async startSession(input: StartSessionInput): Promise<SessionHandle> {
    const approval = input.approvalPolicy === "auto-low-risk" ? "never" : "on-request";
    const prompt = [`Role: ${input.role}`, "", input.initialPrompt].join("\n");
    const result = await this.options.runCommand(
      "codex",
      ["exec", "--json", "-C", input.workspaceRoot, "--sandbox", input.sandboxMode, "--ask-for-approval", approval, "-"],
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
