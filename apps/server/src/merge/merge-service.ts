import type { CommandResult, RunCommand } from "../workspaces/workspace-manager";

export type MergeDecision = "apply" | "reject" | "redispatch";

export type MergeResult = {
  artifactId: string;
  decision: MergeDecision;
  reason: string;
};

export type ApplyArtifactInput = {
  artifactId: string;
  patchPath: string;
  validationCommands: string[];
};

const artifactIdValidationError = (artifactId: string): string | undefined => {
  if (!/^[A-Za-z0-9_-]+$/.test(artifactId)) {
    return `invalid artifact id: ${artifactId}`;
  }
  return undefined;
};

const commandOutputReason = (result: CommandResult, fallback: string): string => {
  const output = [result.stderr, result.stdout].filter((value) => value.length > 0).join("\n");
  return output || fallback;
};

const parseValidationCommand = (validationCommand: string): { command: string; args: string[] } | undefined => {
  const parts = validationCommand.trim().split(/\s+/).filter(Boolean);
  const [command, ...args] = parts;

  if (!command) {
    return undefined;
  }

  return { command, args };
};

export class MergeService {
  constructor(
    private readonly options: {
      repoPath: string;
      runCommand: RunCommand;
    }
  ) {}

  async applyArtifact(input: ApplyArtifactInput): Promise<MergeResult> {
    const artifactIdError = artifactIdValidationError(input.artifactId);
    if (artifactIdError) {
      return {
        artifactId: input.artifactId,
        decision: "reject",
        reason: artifactIdError
      };
    }

    const validationCommands: Array<{ command: string; args: string[] }> = [];
    for (const validationCommand of input.validationCommands) {
      const parsed = parseValidationCommand(validationCommand);
      if (!parsed) {
        return {
          artifactId: input.artifactId,
          decision: "reject",
          reason: "empty validation command"
        };
      }
      validationCommands.push(parsed);
    }

    const apply = await this.options.runCommand("git", ["-C", this.options.repoPath, "apply", input.patchPath]);
    if (apply.exitCode !== 0) {
      return {
        artifactId: input.artifactId,
        decision: "reject",
        reason: commandOutputReason(apply, "patch failed")
      };
    }

    for (const validationCommand of validationCommands) {
      const result = await this.options.runCommand(validationCommand.command, validationCommand.args, this.options.repoPath);
      if (result.exitCode !== 0) {
        const reason = commandOutputReason(result, `${validationCommand.command} failed`);
        const rollback = await this.options.runCommand("git", ["-C", this.options.repoPath, "apply", "-R", input.patchPath]);
        return {
          artifactId: input.artifactId,
          decision: "redispatch",
          reason:
            rollback.exitCode === 0
              ? reason
              : `${reason}\nrollback failed:\n${commandOutputReason(rollback, "patch rollback failed")}`
        };
      }
    }

    return {
      artifactId: input.artifactId,
      decision: "apply",
      reason: "artifact applied and verification passed"
    };
  }
}
