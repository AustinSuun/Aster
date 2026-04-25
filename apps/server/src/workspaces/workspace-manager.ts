import { cp, lstat, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export type CommandResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
};

export type RunCommand = (command: string, args: string[], cwd?: string) => Promise<CommandResult>;

export type WorkspaceDescriptor = {
  id: string;
  kind: "git-worktree" | "temp-copy";
  rootPath: string;
};

const isPathWithin = (childPath: string, parentPath: string) => {
  const relativePath = relative(parentPath, childPath);
  return relativePath === "" || (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath));
};

const pathExists = async (path: string): Promise<boolean> => {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
};

export class WorkspaceManager {
  constructor(
    private readonly options: {
      workspacesRoot: string;
      runCommand: RunCommand;
    }
  ) {}

  async createGitWorktree(input: { repoPath: string; runId: string; taskId: string }): Promise<WorkspaceDescriptor> {
    const id = `${input.runId}-${input.taskId}`;
    const rootPath = join(this.options.workspacesRoot, id);
    const branchName = `aster/${input.runId}/${input.taskId}`;
    await mkdir(this.options.workspacesRoot, { recursive: true });
    const result = await this.options.runCommand("git", [
      "-C",
      input.repoPath,
      "worktree",
      "add",
      rootPath,
      "-b",
      branchName
    ]);

    if (result.exitCode !== 0) {
      throw new Error(`git worktree failed: ${result.stderr || result.stdout}`);
    }

    return { id, kind: "git-worktree", rootPath };
  }

  async createTempCopy(input: { sourcePath: string; runId: string; taskId: string }): Promise<WorkspaceDescriptor> {
    const id = `${input.runId}-${input.taskId}`;
    const rootPath = join(this.options.workspacesRoot, id);
    const sourceRoot = resolve(input.sourcePath);
    const resolvedRootPath = resolve(rootPath);
    await mkdir(this.options.workspacesRoot, { recursive: true });

    if (await pathExists(resolvedRootPath)) {
      throw new Error(`workspace already exists: ${rootPath}`);
    }

    const stagingParent = isPathWithin(resolve(this.options.workspacesRoot), sourceRoot)
      ? dirname(sourceRoot)
      : resolve(this.options.workspacesRoot);
    await mkdir(stagingParent, { recursive: true });
    const copyTarget = await mkdtemp(join(stagingParent, `.aster-copy-${id}-`));

    try {
      await cp(sourceRoot, copyTarget, {
        recursive: true,
        filter: (source) => {
          const resolvedSource = resolve(source);
          return (
            !isPathWithin(resolvedSource, join(sourceRoot, ".git")) &&
            !isPathWithin(resolvedSource, join(sourceRoot, ".aster"))
          );
        }
      });

      await rename(copyTarget, rootPath);
    } catch (error) {
      await rm(copyTarget, { recursive: true, force: true });
      await rm(rootPath, { recursive: true, force: true });
      throw error;
    }

    return { id, kind: "temp-copy", rootPath };
  }
}
