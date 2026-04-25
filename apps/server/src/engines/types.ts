export type EngineRole = "planner" | "reviewer" | "worker";
export type ApprovalPolicy = "conservative" | "tiered" | "auto-low-risk";
export type SandboxMode = "read-only" | "workspace-write" | "danger-full-access";

export type StartSessionInput = {
  role: EngineRole;
  workspaceRoot: string;
  writableRoots: string[];
  approvalPolicy: ApprovalPolicy;
  sandboxMode: SandboxMode;
  initialPrompt: string;
  skipGitRepoCheck?: boolean;
};

export type SessionHandle = {
  id: string;
  role: EngineRole;
  finalMessage: string;
  rawOutput: string;
};

export type CommandRunner = (
  command: string,
  args: string[],
  options?: { cwd?: string; input?: string }
) => Promise<{ stdout: string; stderr: string; exitCode: number }>;

export interface EngineAdapter {
  startSession(input: StartSessionInput): Promise<SessionHandle>;
}
