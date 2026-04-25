import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { RunCommand } from "../workspaces/workspace-manager";

export type VerificationStatus = "passed" | "failed" | "not_run";

export type CollectedArtifact = {
  id: string;
  diffPath: string;
  summaryPath: string;
  verificationStatus: VerificationStatus;
};

const isPathWithin = (childPath: string, parentPath: string) => {
  const relativePath = relative(parentPath, childPath);
  return relativePath === "" || (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath));
};

const assertSafeIdPart = (value: string): void => {
  if (!/^[A-Za-z0-9_]+$/.test(value)) {
    throw new Error(`invalid artifact id: ${value}`);
  }
};

const assertArtifactPath = (artifactRoot: string, artifactsRoot: string): void => {
  if (!isPathWithin(resolve(artifactRoot), resolve(artifactsRoot))) {
    throw new Error(`artifact path escapes artifacts root: ${artifactRoot}`);
  }
};

export class ArtifactCollector {
  constructor(
    private readonly options: {
      artifactsRoot: string;
      runCommand: RunCommand;
    }
  ) {}

  async collect(input: {
    runId: string;
    taskId: string;
    agentId: string;
    workspaceRoot: string;
    summary: string;
    verificationStatus: VerificationStatus;
  }): Promise<CollectedArtifact> {
    assertSafeIdPart(input.runId);
    assertSafeIdPart(input.taskId);
    assertSafeIdPart(input.agentId);

    const id = `${input.taskId}-${input.agentId}`;
    const artifactRoot = join(this.options.artifactsRoot, input.runId, input.taskId);
    assertArtifactPath(artifactRoot, this.options.artifactsRoot);
    const diffPath = join(artifactRoot, "patch.diff");
    const summaryPath = join(artifactRoot, "summary.md");

    const diff = await this.options.runCommand("git", ["-C", input.workspaceRoot, "diff"]);
    if (diff.exitCode !== 0) {
      throw new Error(`git diff failed: ${diff.stderr || diff.stdout}`);
    }

    await mkdir(artifactRoot, { recursive: true });
    await writeFile(diffPath, diff.stdout);
    await writeFile(summaryPath, input.summary);

    return {
      id,
      diffPath,
      summaryPath,
      verificationStatus: input.verificationStatus
    };
  }
}
