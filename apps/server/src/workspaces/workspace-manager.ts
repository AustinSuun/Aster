import { cp, lstat, mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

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

const acquireWorkspaceLock = async (lockPath: string, rootPath: string): Promise<void> => {
  try {
    await mkdir(lockPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`workspace already exists or is being created: ${rootPath}`);
    }
    throw error;
  }
};

const copyWorkspaceContents = async (sourceRoot: string, targetRoot: string): Promise<void> => {
  const entries = await readdir(sourceRoot, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === ".aster") {
      continue;
    }

    await cp(join(sourceRoot, entry.name), join(targetRoot, entry.name), { recursive: true });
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
    const lockPath = `${rootPath}.lock`;
    await mkdir(this.options.workspacesRoot, { recursive: true });
    await acquireWorkspaceLock(lockPath, rootPath);

    let copyTarget: string | undefined;
    try {
      if (await pathExists(resolvedRootPath)) {
        throw new Error(`workspace already exists: ${rootPath}`);
      }

      const stagingParent = resolve(this.options.workspacesRoot);
      await mkdir(stagingParent, { recursive: true });
      copyTarget = await mkdtemp(join(stagingParent, `.aster-copy-${id}-`));

      await copyWorkspaceContents(sourceRoot, copyTarget);

      await rename(copyTarget, rootPath);
    } catch (error) {
      if (copyTarget) {
        await rm(copyTarget, { recursive: true, force: true });
      }
      throw error;
    } finally {
      await rm(lockPath, { recursive: true, force: true });
    }

    return { id, kind: "temp-copy", rootPath };
  }
}
