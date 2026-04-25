import { realpath } from "node:fs/promises";
import { isAbsolute, relative } from "node:path";
import { nanoid } from "nanoid";
import type { ApprovalPolicy, CommandRunner, EngineAdapter, SessionHandle, StartSessionInput } from "./types";

export class CodexAdapter implements EngineAdapter {
  constructor(private readonly options: { runCommand: CommandRunner }) {}

  async startSession(input: StartSessionInput): Promise<SessionHandle> {
    const normalizedInput = await normalizeStartSessionInput(input);
    const prompt = [`Role: ${normalizedInput.role}`, "", normalizedInput.initialPrompt].join("\n");
    const result = await this.options.runCommand(
      "codex",
      codexExecArgs(normalizedInput),
      { cwd: normalizedInput.workspaceRoot, input: prompt }
    );

    if (result.exitCode !== 0) {
      throw new Error(`codex exec failed\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
    }

    const turnFailure = parseTurnFailure(result.stdout);
    if (turnFailure) {
      throw new Error(`codex exec failed\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}\nreason:\n${turnFailure}`);
    }

    return {
      id: `codex_${nanoid(10)}`,
      role: normalizedInput.role,
      finalMessage: parseFinalMessage(result.stdout),
      rawOutput: result.stdout
    };
  }
}

async function normalizeStartSessionInput(input: StartSessionInput): Promise<StartSessionInput> {
  const workspaceRoot = await normalizeRoot(input.workspaceRoot, "workspaceRoot");
  const writableRoots = [...new Set(await Promise.all(input.writableRoots.map((root) => normalizeRoot(root, "writableRoots"))))].sort();

  for (const root of writableRoots) {
    if (root !== workspaceRoot && isPathWithin(workspaceRoot, root)) {
      throw new Error(`writableRoots cannot be an ancestor of workspaceRoot: ${root}`);
    }
  }

  return { ...input, workspaceRoot, writableRoots };
}

async function normalizeRoot(root: string, label: string): Promise<string> {
  if (!isAbsolute(root)) {
    throw new Error(`${label} must be absolute: ${root}`);
  }

  return realpath(root);
}

function isPathWithin(childPath: string, parentPath: string): boolean {
  const relativePath = relative(parentPath, childPath);
  return relativePath === "" || (!relativePath.startsWith("..") && !isAbsolute(relativePath));
}

function approvalPolicyValue(policy: ApprovalPolicy): string {
  switch (policy) {
    case "conservative":
    case "tiered":
      return "on-request";
    case "auto-low-risk":
      return "never";
    default:
      throw new Error(`Unsupported approval policy: ${String(policy)}`);
  }
}

function codexExecArgs(input: StartSessionInput): string[] {
  const args = [
    "exec",
    "--json",
    "-C",
    input.workspaceRoot,
    "--sandbox",
    input.sandboxMode,
    "-c",
    `approval_policy="${approvalPolicyValue(input.approvalPolicy)}"`
  ];
  const extraWritableRoots = [...new Set(input.writableRoots.filter((root) => root !== input.workspaceRoot))];

  for (const root of extraWritableRoots) {
    args.push("--add-dir", root);
  }

  if (input.skipGitRepoCheck) {
    args.push("--skip-git-repo-check");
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

function parseTurnFailure(stdout: string): string | undefined {
  const lines = stdout.split("\n").filter(Boolean);
  for (const line of lines.reverse()) {
    try {
      const event = JSON.parse(line) as { type?: string; message?: string; error?: { message?: string } };
      if (event.type === "turn.failed") {
        return event.error?.message ?? event.message ?? line;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}
