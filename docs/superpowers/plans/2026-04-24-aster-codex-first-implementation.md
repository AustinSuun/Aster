# Aster Codex-First Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Aster v1 as a local web workspace that orchestrates real Codex CLI sessions for multi-agent code collaboration.

**Architecture:** Aster is a TypeScript monorepo with a Node.js backend and a React frontend. The backend owns event logging, state projection, workspace management, Codex process execution, artifact collection, merging, and run orchestration. The frontend reads projected run state from the backend and renders Overview, Run, and Conversation views.

**Tech Stack:** Node.js, TypeScript, pnpm workspaces, Vitest, Fastify, React, Vite, git CLI, Codex CLI.

---

## File Structure

Create this structure:

```text
package.json
pnpm-workspace.yaml
tsconfig.base.json
apps/server/package.json
apps/server/tsconfig.json
apps/server/src/index.ts
apps/server/src/events/types.ts
apps/server/src/events/event-log.ts
apps/server/src/events/projector.ts
apps/server/src/workspaces/workspace-manager.ts
apps/server/src/engines/types.ts
apps/server/src/engines/codex-adapter.ts
apps/server/src/artifacts/artifact-collector.ts
apps/server/src/merge/merge-service.ts
apps/server/src/orchestration/ops-service.ts
apps/server/src/http/routes.ts
apps/server/tests/events.test.ts
apps/server/tests/workspace-manager.test.ts
apps/server/tests/codex-adapter.test.ts
apps/server/tests/artifact-collector.test.ts
apps/server/tests/merge-service.test.ts
apps/server/tests/ops-service.test.ts
apps/web/package.json
apps/web/tsconfig.json
apps/web/index.html
apps/web/src/main.tsx
apps/web/src/App.tsx
apps/web/src/api.ts
apps/web/src/styles.css
apps/web/src/views/OverviewView.tsx
apps/web/src/views/RunView.tsx
apps/web/src/views/ConversationView.tsx
apps/web/src/components/Layout.tsx
apps/web/src/components/StatusBadge.tsx
apps/web/src/components/AgentPanel.tsx
apps/web/src/components/TaskTimeline.tsx
apps/web/tests/App.test.tsx
```

Responsibilities:

- `events/types.ts`: event and state types shared by server modules.
- `events/event-log.ts`: append-only JSONL writer and reader.
- `events/projector.ts`: derives `AsterState` from event streams.
- `workspaces/workspace-manager.ts`: creates Git worktrees and temporary workspace copies.
- `engines/types.ts`: engine adapter interface and session/artifact types.
- `engines/codex-adapter.ts`: thin wrapper around `codex exec`.
- `artifacts/artifact-collector.ts`: converts workspace diffs and summary files into artifact bundles.
- `merge/merge-service.ts`: applies patches to the main workspace and runs validation commands.
- `orchestration/ops-service.ts`: run/task state transitions and dispatch logic.
- `http/routes.ts`: REST endpoints for runs, tasks, artifacts, and messages.
- `apps/web/src/views/*`: the three Aster UI views.

## Task 1: Project Scaffold

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `apps/server/package.json`
- Create: `apps/server/tsconfig.json`
- Create: `apps/server/src/index.ts`
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/index.html`
- Create: `apps/web/src/main.tsx`
- Create: `apps/web/src/App.tsx`
- Create: `apps/web/src/styles.css`

- [ ] **Step 1: Create root package metadata**

Create `package.json`:

```json
{
  "name": "aster",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "lint": "pnpm -r lint",
    "dev:server": "pnpm --filter @aster/server dev",
    "dev:web": "pnpm --filter @aster/web dev"
  },
  "packageManager": "pnpm@9.15.0"
}
```

- [ ] **Step 2: Create workspace file**

Create `pnpm-workspace.yaml`:

```yaml
packages:
  - "apps/*"
```

- [ ] **Step 3: Create shared TypeScript config**

Create `tsconfig.base.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "resolveJsonModule": true
  }
}
```

- [ ] **Step 4: Create server package**

Create `apps/server/package.json`:

```json
{
  "name": "@aster/server",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "lint": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "fastify": "^5.2.1",
    "nanoid": "^5.0.9"
  },
  "devDependencies": {
    "@types/node": "^22.10.5",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 5: Create server TypeScript config**

Create `apps/server/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": ".",
    "types": ["node", "vitest/globals"]
  },
  "include": ["src/**/*.ts", "tests/**/*.ts"]
}
```

- [ ] **Step 6: Create minimal server entry**

Create `apps/server/src/index.ts`:

```ts
import Fastify from "fastify";

const server = Fastify({ logger: true });

server.get("/health", async () => ({ ok: true }));

const port = Number(process.env.PORT ?? 4317);
const host = process.env.HOST ?? "127.0.0.1";

await server.listen({ host, port });
```

- [ ] **Step 7: Create web package**

Create `apps/web/package.json`:

```json
{
  "name": "@aster/web",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite --host 127.0.0.1",
    "build": "tsc -p tsconfig.json && vite build",
    "test": "vitest run",
    "lint": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@vitejs/plugin-react": "^4.3.4",
    "lucide-react": "^0.468.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "vite": "^6.0.7"
  },
  "devDependencies": {
    "@testing-library/react": "^16.1.0",
    "@types/react": "^19.0.2",
    "@types/react-dom": "^19.0.2",
    "jsdom": "^25.0.1",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 8: Create web TypeScript config**

Create `apps/web/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "jsx": "react-jsx",
    "types": ["vitest/globals", "jsdom"],
    "allowSyntheticDefaultImports": true,
    "isolatedModules": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "src/**/*.tsx", "tests/**/*.ts", "tests/**/*.tsx"]
}
```

- [ ] **Step 9: Create web HTML entry**

Create `apps/web/index.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Aster</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 10: Create minimal React entry**

Create `apps/web/src/main.tsx`:

```tsx
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);
```

Create `apps/web/src/App.tsx`:

```tsx
export function App() {
  return (
    <main className="app-shell">
      <h1>Aster</h1>
      <p>Codex-first multi-agent workspace</p>
    </main>
  );
}
```

Create `apps/web/src/styles.css`:

```css
:root {
  color: #171717;
  background: #f7f7f5;
  font-family: "PingFang SC", "Noto Sans SC", system-ui, sans-serif;
}

body {
  margin: 0;
}

.app-shell {
  padding: 32px;
}
```

- [ ] **Step 11: Install dependencies**

Run: `pnpm install`

Expected: exits 0 and creates `pnpm-lock.yaml`.

- [ ] **Step 12: Verify scaffold builds**

Run: `pnpm build`

Expected: both packages compile successfully.

- [ ] **Step 13: Commit scaffold**

```bash
git add package.json pnpm-workspace.yaml tsconfig.base.json apps pnpm-lock.yaml
git commit -m "chore: scaffold Aster workspace"
```

## Task 2: Event Log And State Projection

**Files:**
- Create: `apps/server/src/events/types.ts`
- Create: `apps/server/src/events/event-log.ts`
- Create: `apps/server/src/events/projector.ts`
- Create: `apps/server/tests/events.test.ts`

- [ ] **Step 1: Write event log tests**

Create `apps/server/tests/events.test.ts`:

```ts
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { JsonlEventLog } from "../src/events/event-log";
import { projectEvents } from "../src/events/projector";
import type { AsterEvent } from "../src/events/types";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function createLog() {
  tempDir = await mkdtemp(join(tmpdir(), "aster-events-"));
  return new JsonlEventLog(join(tempDir, "events.jsonl"));
}

describe("JsonlEventLog", () => {
  it("appends and reads events in order", async () => {
    const log = await createLog();
    const event: AsterEvent = {
      ts: "2026-04-24T00:00:00.000Z",
      type: "run.created",
      run_id: "run_1",
      payload: { goal: "add tests", repo_path: "/repo" }
    };

    await log.append(event);
    await log.append({ ...event, type: "run.completed" });

    await expect(log.readAll()).resolves.toEqual([
      event,
      { ...event, type: "run.completed" }
    ]);

    await expect(readFile(join(tempDir!, "events.jsonl"), "utf8")).resolves.toContain("run.created");
  });

  it("projects run, task, agent, artifact, and merge state", () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship feature", repo_path: "/repo" }
      },
      {
        ts: "2026-04-24T00:00:01.000Z",
        type: "task.proposed",
        run_id: "run_1",
        task_id: "task_1",
        payload: {
          title: "edit auth",
          owner_paths: ["src/auth"],
          validation_commands: ["pnpm test"]
        }
      },
      {
        ts: "2026-04-24T00:00:02.000Z",
        type: "agent.spawned",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        payload: { role: "worker", engine: "codex", status: "running" }
      },
      {
        ts: "2026-04-24T00:00:03.000Z",
        type: "workspace.ready",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        workspace_id: "ws_1",
        payload: { kind: "git-worktree", root_path: "/repo/.aster/ws_1" }
      },
      {
        ts: "2026-04-24T00:00:04.000Z",
        type: "artifact.submitted",
        run_id: "run_1",
        task_id: "task_1",
        agent_id: "worker_1",
        artifact_id: "artifact_1",
        payload: {
          diff_path: "artifacts/a.diff",
          summary_path: "artifacts/summary.md",
          verification_status: "passed"
        }
      },
      {
        ts: "2026-04-24T00:00:05.000Z",
        type: "merge.applied",
        run_id: "run_1",
        task_id: "task_1",
        artifact_id: "artifact_1",
        decision_id: "merge_1",
        payload: { decision: "apply", reason: "verification passed" }
      }
    ];

    const state = projectEvents(events);

    expect(state.runs["run_1"].status).toBe("running");
    expect(state.tasks["task_1"].owner_paths).toEqual(["src/auth"]);
    expect(state.agents["worker_1"].role).toBe("worker");
    expect(state.workspaces["ws_1"].kind).toBe("git-worktree");
    expect(state.artifacts["artifact_1"].verification_status).toBe("passed");
    expect(state.mergeDecisions["merge_1"].decision).toBe("apply");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- events.test.ts`

Expected: FAIL because `event-log`, `projector`, and `types` do not exist.

- [ ] **Step 3: Implement event types**

Create `apps/server/src/events/types.ts`:

```ts
export type EventType =
  | "run.created"
  | "run.updated"
  | "run.completed"
  | "run.failed"
  | "run.needs_attention"
  | "task.proposed"
  | "task.approved"
  | "task.updated"
  | "task.dispatched"
  | "task.failed"
  | "task.completed"
  | "agent.spawned"
  | "agent.resumed"
  | "agent.interrupted"
  | "agent.closed"
  | "workspace.created"
  | "workspace.ready"
  | "workspace.cleaned"
  | "message.appended"
  | "artifact.submitted"
  | "artifact.reviewed"
  | "validation.started"
  | "validation.completed"
  | "merge.proposed"
  | "merge.applied"
  | "merge.rejected"
  | "merge.redispatched";

export type AsterEvent = {
  ts: string;
  type: EventType;
  run_id: string;
  task_id?: string;
  agent_id?: string;
  workspace_id?: string;
  artifact_id?: string;
  decision_id?: string;
  payload: Record<string, unknown>;
};

export type RunState = {
  id: string;
  goal: string;
  repo_path: string;
  status: "running" | "completed" | "failed" | "needs_attention";
  created_at: string;
  updated_at: string;
};

export type TaskState = {
  id: string;
  run_id: string;
  title: string;
  status: "proposed" | "approved" | "dispatched" | "completed" | "failed";
  owner_paths: string[];
  validation_commands: string[];
  updated_at: string;
};

export type AgentState = {
  id: string;
  run_id: string;
  task_id?: string;
  role: "planner" | "reviewer" | "worker";
  engine: "codex";
  status: "running" | "closed" | "interrupted";
  updated_at: string;
};

export type WorkspaceState = {
  id: string;
  run_id: string;
  task_id?: string;
  agent_id?: string;
  kind: "git-worktree" | "temp-copy";
  root_path: string;
  updated_at: string;
};

export type ArtifactState = {
  id: string;
  run_id: string;
  task_id: string;
  agent_id?: string;
  diff_path: string;
  summary_path: string;
  verification_status: "passed" | "failed" | "not_run";
  updated_at: string;
};

export type MergeDecisionState = {
  id: string;
  run_id: string;
  task_id?: string;
  artifact_id: string;
  decision: "apply" | "reject" | "redispatch";
  reason: string;
  updated_at: string;
};

export type AsterState = {
  runs: Record<string, RunState>;
  tasks: Record<string, TaskState>;
  agents: Record<string, AgentState>;
  workspaces: Record<string, WorkspaceState>;
  artifacts: Record<string, ArtifactState>;
  mergeDecisions: Record<string, MergeDecisionState>;
};
```

- [ ] **Step 4: Implement JSONL event log**

Create `apps/server/src/events/event-log.ts`:

```ts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { AsterEvent } from "./types";

export class JsonlEventLog {
  constructor(private readonly filePath: string) {}

  async append(event: AsterEvent): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(event)}\n`, { flag: "a" });
  }

  async readAll(): Promise<AsterEvent[]> {
    let content = "";
    try {
      content = await readFile(this.filePath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }

    return content
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as AsterEvent);
  }
}
```

- [ ] **Step 5: Implement projector**

Create `apps/server/src/events/projector.ts`:

```ts
import type {
  AgentState,
  AsterEvent,
  AsterState,
  ArtifactState,
  MergeDecisionState,
  RunState,
  TaskState,
  WorkspaceState
} from "./types";

const emptyState = (): AsterState => ({
  runs: {},
  tasks: {},
  agents: {},
  workspaces: {},
  artifacts: {},
  mergeDecisions: {}
});

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const stringValue = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

export function projectEvents(events: AsterEvent[]): AsterState {
  const state = emptyState();

  for (const event of events) {
    if (event.type === "run.created") {
      state.runs[event.run_id] = {
        id: event.run_id,
        goal: stringValue(event.payload.goal),
        repo_path: stringValue(event.payload.repo_path),
        status: "running",
        created_at: event.ts,
        updated_at: event.ts
      } satisfies RunState;
    }

    if (event.type === "run.completed" || event.type === "run.failed" || event.type === "run.needs_attention") {
      const run = state.runs[event.run_id];
      if (run) {
        run.status =
          event.type === "run.completed" ? "completed" : event.type === "run.failed" ? "failed" : "needs_attention";
        run.updated_at = event.ts;
      }
    }

    if (event.type === "task.proposed" && event.task_id) {
      state.tasks[event.task_id] = {
        id: event.task_id,
        run_id: event.run_id,
        title: stringValue(event.payload.title),
        status: "proposed",
        owner_paths: stringArray(event.payload.owner_paths),
        validation_commands: stringArray(event.payload.validation_commands),
        updated_at: event.ts
      } satisfies TaskState;
    }

    if (
      (event.type === "task.approved" ||
        event.type === "task.dispatched" ||
        event.type === "task.completed" ||
        event.type === "task.failed") &&
      event.task_id
    ) {
      const task = state.tasks[event.task_id];
      if (task) {
        task.status = event.type.split(".")[1] as TaskState["status"];
        task.updated_at = event.ts;
      }
    }

    if (event.type === "agent.spawned" && event.agent_id) {
      state.agents[event.agent_id] = {
        id: event.agent_id,
        run_id: event.run_id,
        task_id: event.task_id,
        role: stringValue(event.payload.role) as AgentState["role"],
        engine: "codex",
        status: "running",
        updated_at: event.ts
      } satisfies AgentState;
    }

    if ((event.type === "agent.closed" || event.type === "agent.interrupted") && event.agent_id) {
      const agent = state.agents[event.agent_id];
      if (agent) {
        agent.status = event.type === "agent.closed" ? "closed" : "interrupted";
        agent.updated_at = event.ts;
      }
    }

    if (event.type === "workspace.ready" && event.workspace_id) {
      state.workspaces[event.workspace_id] = {
        id: event.workspace_id,
        run_id: event.run_id,
        task_id: event.task_id,
        agent_id: event.agent_id,
        kind: stringValue(event.payload.kind) as WorkspaceState["kind"],
        root_path: stringValue(event.payload.root_path),
        updated_at: event.ts
      } satisfies WorkspaceState;
    }

    if (event.type === "artifact.submitted" && event.artifact_id && event.task_id) {
      state.artifacts[event.artifact_id] = {
        id: event.artifact_id,
        run_id: event.run_id,
        task_id: event.task_id,
        agent_id: event.agent_id,
        diff_path: stringValue(event.payload.diff_path),
        summary_path: stringValue(event.payload.summary_path),
        verification_status: stringValue(event.payload.verification_status, "not_run") as ArtifactState["verification_status"],
        updated_at: event.ts
      } satisfies ArtifactState;
    }

    if (
      (event.type === "merge.applied" || event.type === "merge.rejected" || event.type === "merge.redispatched") &&
      event.decision_id &&
      event.artifact_id
    ) {
      state.mergeDecisions[event.decision_id] = {
        id: event.decision_id,
        run_id: event.run_id,
        task_id: event.task_id,
        artifact_id: event.artifact_id,
        decision: stringValue(event.payload.decision) as MergeDecisionState["decision"],
        reason: stringValue(event.payload.reason),
        updated_at: event.ts
      } satisfies MergeDecisionState;
    }
  }

  return state;
}
```

- [ ] **Step 6: Run event tests**

Run: `pnpm --filter @aster/server test -- events.test.ts`

Expected: PASS.

- [ ] **Step 7: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 8: Commit event layer**

```bash
git add apps/server/src/events apps/server/tests/events.test.ts
git commit -m "feat: add event log projection"
```

## Task 3: Workspace Manager

**Files:**
- Create: `apps/server/src/workspaces/workspace-manager.ts`
- Create: `apps/server/tests/workspace-manager.test.ts`

- [ ] **Step 1: Write workspace manager tests**

Create `apps/server/tests/workspace-manager.test.ts`:

```ts
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceManager } from "../src/workspaces/workspace-manager";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

async function createTempDir() {
  tempDir = await mkdtemp(join(tmpdir(), "aster-workspaces-"));
  return tempDir;
}

describe("WorkspaceManager", () => {
  it("creates deterministic worktree metadata with an injectable command runner", async () => {
    const root = await createTempDir();
    const commands: string[][] = [];
    const manager = new WorkspaceManager({
      workspacesRoot: join(root, ".aster", "workspaces"),
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }
    });

    const workspace = await manager.createGitWorktree({
      repoPath: root,
      runId: "run_1",
      taskId: "task_1"
    });

    expect(workspace.kind).toBe("git-worktree");
    expect(workspace.rootPath).toContain("run_1-task_1");
    expect(commands[0]).toEqual(["git", "-C", root, "worktree", "add", workspace.rootPath, "-b", "aster/run_1/task_1"]);
  });

  it("creates a temporary copy workspace", async () => {
    const root = await createTempDir();
    await writeFile(join(root, "README.md"), "hello");
    const manager = new WorkspaceManager({
      workspacesRoot: join(root, ".aster", "workspaces"),
      runCommand: async () => ({ stdout: "", stderr: "", exitCode: 0 })
    });

    const workspace = await manager.createTempCopy({
      sourcePath: root,
      runId: "run_1",
      taskId: "task_docs"
    });

    expect(workspace.kind).toBe("temp-copy");
    await expect(readFile(join(workspace.rootPath, "README.md"), "utf8")).resolves.toBe("hello");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- workspace-manager.test.ts`

Expected: FAIL because `workspace-manager.ts` does not exist.

- [ ] **Step 3: Implement workspace manager**

Create `apps/server/src/workspaces/workspace-manager.ts`:

```ts
import { cp, mkdir } from "node:fs/promises";
import { join } from "node:path";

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
    const result = await this.options.runCommand("git", ["-C", input.repoPath, "worktree", "add", rootPath, "-b", branchName]);

    if (result.exitCode !== 0) {
      throw new Error(`git worktree failed: ${result.stderr || result.stdout}`);
    }

    return { id, kind: "git-worktree", rootPath };
  }

  async createTempCopy(input: { sourcePath: string; runId: string; taskId: string }): Promise<WorkspaceDescriptor> {
    const id = `${input.runId}-${input.taskId}`;
    const rootPath = join(this.options.workspacesRoot, id);
    await mkdir(this.options.workspacesRoot, { recursive: true });
    await cp(input.sourcePath, rootPath, {
      recursive: true,
      filter: (source) => !source.includes(`${input.sourcePath}/.git`) && !source.includes(`${input.sourcePath}/.aster`)
    });
    return { id, kind: "temp-copy", rootPath };
  }
}
```

- [ ] **Step 4: Run workspace tests**

Run: `pnpm --filter @aster/server test -- workspace-manager.test.ts`

Expected: PASS.

- [ ] **Step 5: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 6: Commit workspace manager**

```bash
git add apps/server/src/workspaces apps/server/tests/workspace-manager.test.ts
git commit -m "feat: add workspace manager"
```

## Task 4: Codex Adapter

**Files:**
- Create: `apps/server/src/engines/types.ts`
- Create: `apps/server/src/engines/codex-adapter.ts`
- Create: `apps/server/tests/codex-adapter.test.ts`

- [ ] **Step 1: Write Codex adapter tests**

Create `apps/server/tests/codex-adapter.test.ts`:

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- codex-adapter.test.ts`

Expected: FAIL because engine files do not exist.

- [ ] **Step 3: Implement engine types**

Create `apps/server/src/engines/types.ts`:

```ts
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
```

- [ ] **Step 4: Implement Codex adapter**

Create `apps/server/src/engines/codex-adapter.ts`:

```ts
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
```

- [ ] **Step 5: Run Codex adapter tests**

Run: `pnpm --filter @aster/server test -- codex-adapter.test.ts`

Expected: PASS.

- [ ] **Step 6: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 7: Commit Codex adapter**

```bash
git add apps/server/src/engines apps/server/tests/codex-adapter.test.ts
git commit -m "feat: add Codex engine adapter"
```

## Task 5: Artifact Collection

**Files:**
- Create: `apps/server/src/artifacts/artifact-collector.ts`
- Create: `apps/server/tests/artifact-collector.test.ts`

- [ ] **Step 1: Write artifact collector tests**

Create `apps/server/tests/artifact-collector.test.ts`:

```ts
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArtifactCollector } from "../src/artifacts/artifact-collector";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

describe("ArtifactCollector", () => {
  it("writes diff and summary files for a task artifact", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "aster-artifacts-"));
    const collector = new ArtifactCollector({
      artifactsRoot: join(tempDir, "artifacts"),
      runCommand: async () => ({ stdout: "diff --git a/a.ts b/a.ts\n", stderr: "", exitCode: 0 })
    });

    const artifact = await collector.collect({
      runId: "run_1",
      taskId: "task_1",
      agentId: "worker_1",
      workspaceRoot: join(tempDir, "workspace"),
      summary: "Changed auth tests",
      verificationStatus: "passed"
    });

    await expect(readFile(artifact.diffPath, "utf8")).resolves.toContain("diff --git");
    await expect(readFile(artifact.summaryPath, "utf8")).resolves.toContain("Changed auth tests");
    expect(artifact.verificationStatus).toBe("passed");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- artifact-collector.test.ts`

Expected: FAIL because `artifact-collector.ts` does not exist.

- [ ] **Step 3: Implement artifact collector**

Create `apps/server/src/artifacts/artifact-collector.ts`:

```ts
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { RunCommand } from "../workspaces/workspace-manager";

export type CollectedArtifact = {
  id: string;
  diffPath: string;
  summaryPath: string;
  verificationStatus: "passed" | "failed" | "not_run";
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
    verificationStatus: "passed" | "failed" | "not_run";
  }): Promise<CollectedArtifact> {
    const id = `${input.taskId}-${input.agentId}`;
    const artifactRoot = join(this.options.artifactsRoot, input.runId, input.taskId);
    const diffPath = join(artifactRoot, "patch.diff");
    const summaryPath = join(artifactRoot, "summary.md");
    await mkdir(artifactRoot, { recursive: true });

    const diff = await this.options.runCommand("git", ["-C", input.workspaceRoot, "diff"]);
    if (diff.exitCode !== 0) {
      throw new Error(`git diff failed: ${diff.stderr || diff.stdout}`);
    }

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
```

- [ ] **Step 4: Run artifact collector tests**

Run: `pnpm --filter @aster/server test -- artifact-collector.test.ts`

Expected: PASS.

- [ ] **Step 5: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 6: Commit artifact collector**

```bash
git add apps/server/src/artifacts apps/server/tests/artifact-collector.test.ts
git commit -m "feat: add artifact collector"
```

## Task 6: Merge Service

**Files:**
- Create: `apps/server/src/merge/merge-service.ts`
- Create: `apps/server/tests/merge-service.test.ts`

- [ ] **Step 1: Write merge service tests**

Create `apps/server/tests/merge-service.test.ts`:

```ts
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MergeService } from "../src/merge/merge-service";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

describe("MergeService", () => {
  it("applies a patch and runs validation commands", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "aster-merge-"));
    const patchPath = join(tempDir, "patch.diff");
    await writeFile(patchPath, "diff content");
    const commands: string[][] = [];
    const service = new MergeService({
      repoPath: tempDir,
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        return { stdout: "", stderr: "", exitCode: 0 };
      }
    });

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath,
      validationCommands: ["pnpm test", "pnpm lint"]
    });

    expect(decision.decision).toBe("apply");
    expect(commands).toEqual([
      ["git", "-C", tempDir, "apply", patchPath],
      ["pnpm", "test"],
      ["pnpm", "lint"]
    ]);
  });

  it("rejects an artifact when patch application fails", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "aster-merge-"));
    const service = new MergeService({
      repoPath: tempDir,
      runCommand: async (command) => ({
        stdout: "",
        stderr: command === "git" ? "patch failed" : "",
        exitCode: command === "git" ? 1 : 0
      })
    });

    const decision = await service.applyArtifact({
      artifactId: "artifact_1",
      patchPath: join(tempDir, "patch.diff"),
      validationCommands: ["pnpm test"]
    });

    expect(decision.decision).toBe("reject");
    expect(decision.reason).toContain("patch failed");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- merge-service.test.ts`

Expected: FAIL because `merge-service.ts` does not exist.

- [ ] **Step 3: Implement merge service**

Create `apps/server/src/merge/merge-service.ts`:

```ts
import type { RunCommand } from "../workspaces/workspace-manager";

export type MergeResult = {
  artifactId: string;
  decision: "apply" | "reject" | "redispatch";
  reason: string;
};

export class MergeService {
  constructor(
    private readonly options: {
      repoPath: string;
      runCommand: RunCommand;
    }
  ) {}

  async applyArtifact(input: {
    artifactId: string;
    patchPath: string;
    validationCommands: string[];
  }): Promise<MergeResult> {
    const apply = await this.options.runCommand("git", ["-C", this.options.repoPath, "apply", input.patchPath]);
    if (apply.exitCode !== 0) {
      return {
        artifactId: input.artifactId,
        decision: "reject",
        reason: apply.stderr || apply.stdout || "patch failed"
      };
    }

    for (const validationCommand of input.validationCommands) {
      const [command, ...args] = validationCommand.split(" ");
      const result = await this.options.runCommand(command, args, this.options.repoPath);
      if (result.exitCode !== 0) {
        return {
          artifactId: input.artifactId,
          decision: "redispatch",
          reason: result.stderr || result.stdout || `${validationCommand} failed`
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
```

- [ ] **Step 4: Run merge service tests**

Run: `pnpm --filter @aster/server test -- merge-service.test.ts`

Expected: PASS.

- [ ] **Step 5: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 6: Commit merge service**

```bash
git add apps/server/src/merge apps/server/tests/merge-service.test.ts
git commit -m "feat: add merge service"
```

## Task 7: Ops Service

**Files:**
- Create: `apps/server/src/orchestration/ops-service.ts`
- Create: `apps/server/tests/ops-service.test.ts`

- [ ] **Step 1: Write Ops service test**

Create `apps/server/tests/ops-service.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { OpsService } from "../src/orchestration/ops-service";
import type { AsterEvent } from "../src/events/types";

describe("OpsService", () => {
  it("creates a run, proposes a task, dispatches a worker, and records an artifact", async () => {
    const events: AsterEvent[] = [];
    const service = new OpsService({
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => "2026-04-24T00:00:00.000Z",
      ids: {
        run: () => "run_1",
        task: () => "task_1",
        agent: () => "worker_1",
        workspace: () => "ws_1",
        artifact: () => "artifact_1"
      }
    });

    await service.createRun({
      goal: "add auth tests",
      repoPath: "/repo"
    });

    await service.proposeTask({
      runId: "run_1",
      title: "edit auth tests",
      ownerPaths: ["tests/auth"],
      validationCommands: ["pnpm test auth"]
    });

    await service.dispatchWorker({
      runId: "run_1",
      taskId: "task_1",
      workspaceRoot: "/repo/.aster/ws_1"
    });

    await service.submitArtifact({
      runId: "run_1",
      taskId: "task_1",
      agentId: "worker_1",
      artifactId: "artifact_1",
      diffPath: "artifacts/patch.diff",
      summaryPath: "artifacts/summary.md",
      verificationStatus: "passed"
    });

    expect(events.map((event) => event.type)).toEqual([
      "run.created",
      "task.proposed",
      "agent.spawned",
      "workspace.ready",
      "task.dispatched",
      "artifact.submitted"
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- ops-service.test.ts`

Expected: FAIL because `ops-service.ts` does not exist.

- [ ] **Step 3: Implement Ops service**

Create `apps/server/src/orchestration/ops-service.ts`:

```ts
import type { AsterEvent } from "../events/types";

export class OpsService {
  constructor(
    private readonly options: {
      appendEvent: (event: AsterEvent) => Promise<void>;
      now: () => string;
      ids: {
        run: () => string;
        task: () => string;
        agent: () => string;
        workspace: () => string;
        artifact: () => string;
      };
    }
  ) {}

  async createRun(input: { goal: string; repoPath: string }): Promise<string> {
    const runId = this.options.ids.run();
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "run.created",
      run_id: runId,
      payload: { goal: input.goal, repo_path: input.repoPath }
    });
    return runId;
  }

  async proposeTask(input: {
    runId: string;
    title: string;
    ownerPaths: string[];
    validationCommands: string[];
  }): Promise<string> {
    const taskId = this.options.ids.task();
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "task.proposed",
      run_id: input.runId,
      task_id: taskId,
      payload: {
        title: input.title,
        owner_paths: input.ownerPaths,
        validation_commands: input.validationCommands
      }
    });
    return taskId;
  }

  async dispatchWorker(input: { runId: string; taskId: string; workspaceRoot: string }): Promise<string> {
    const agentId = this.options.ids.agent();
    const workspaceId = this.options.ids.workspace();
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "agent.spawned",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: agentId,
      payload: { role: "worker", engine: "codex", status: "running" }
    });
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "workspace.ready",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: agentId,
      workspace_id: workspaceId,
      payload: { kind: "git-worktree", root_path: input.workspaceRoot }
    });
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "task.dispatched",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: agentId,
      workspace_id: workspaceId,
      payload: {}
    });
    return agentId;
  }

  async submitArtifact(input: {
    runId: string;
    taskId: string;
    agentId: string;
    artifactId: string;
    diffPath: string;
    summaryPath: string;
    verificationStatus: "passed" | "failed" | "not_run";
  }): Promise<void> {
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "artifact.submitted",
      run_id: input.runId,
      task_id: input.taskId,
      agent_id: input.agentId,
      artifact_id: input.artifactId,
      payload: {
        diff_path: input.diffPath,
        summary_path: input.summaryPath,
        verification_status: input.verificationStatus
      }
    });
  }
}
```

- [ ] **Step 4: Run Ops service tests**

Run: `pnpm --filter @aster/server test -- ops-service.test.ts`

Expected: PASS.

- [ ] **Step 5: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 6: Commit Ops service**

```bash
git add apps/server/src/orchestration apps/server/tests/ops-service.test.ts
git commit -m "feat: add Ops orchestration service"
```

## Task 8: HTTP API

**Files:**
- Create: `apps/server/src/http/routes.ts`
- Modify: `apps/server/src/index.ts`
- Create: `apps/server/tests/http.test.ts`

- [ ] **Step 1: Write HTTP route tests**

Create `apps/server/tests/http.test.ts`:

```ts
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerRoutes } from "../src/http/routes";
import type { AsterEvent } from "../src/events/types";

describe("HTTP routes", () => {
  it("returns projected state and appends user messages", async () => {
    const events: AsterEvent[] = [
      {
        ts: "2026-04-24T00:00:00.000Z",
        type: "run.created",
        run_id: "run_1",
        payload: { goal: "ship", repo_path: "/repo" }
      }
    ];
    const app = Fastify();
    await registerRoutes(app, {
      readEvents: async () => events,
      appendEvent: async (event) => {
        events.push(event);
      },
      now: () => "2026-04-24T00:01:00.000Z"
    });

    const stateResponse = await app.inject({ method: "GET", url: "/api/state" });
    expect(stateResponse.statusCode).toBe(200);
    expect(stateResponse.json().runs.run_1.goal).toBe("ship");

    const messageResponse = await app.inject({
      method: "POST",
      url: "/api/runs/run_1/messages",
      payload: { agent_id: "worker_1", content: "focus on tests" }
    });

    expect(messageResponse.statusCode).toBe(200);
    expect(events.at(-1)?.type).toBe("message.appended");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @aster/server test -- http.test.ts`

Expected: FAIL because `routes.ts` does not exist.

- [ ] **Step 3: Implement routes**

Create `apps/server/src/http/routes.ts`:

```ts
import type { FastifyInstance } from "fastify";
import { projectEvents } from "../events/projector";
import type { AsterEvent } from "../events/types";

export async function registerRoutes(
  app: FastifyInstance,
  deps: {
    readEvents: () => Promise<AsterEvent[]>;
    appendEvent: (event: AsterEvent) => Promise<void>;
    now: () => string;
  }
) {
  app.get("/api/state", async () => projectEvents(await deps.readEvents()));

  app.post<{
    Params: { runId: string };
    Body: { agent_id?: string; task_id?: string; content: string };
  }>("/api/runs/:runId/messages", async (request) => {
    await deps.appendEvent({
      ts: deps.now(),
      type: "message.appended",
      run_id: request.params.runId,
      task_id: request.body.task_id,
      agent_id: request.body.agent_id,
      payload: { content: request.body.content, source: "user" }
    });
    return { ok: true };
  });
}
```

- [ ] **Step 4: Wire routes into server entry**

Replace `apps/server/src/index.ts` with:

```ts
import { join } from "node:path";
import Fastify from "fastify";
import { JsonlEventLog } from "./events/event-log";
import { registerRoutes } from "./http/routes";

const server = Fastify({ logger: true });
const dataDir = process.env.ASTER_DATA_DIR ?? join(process.cwd(), ".aster");
const eventLog = new JsonlEventLog(join(dataDir, "events.jsonl"));

server.get("/health", async () => ({ ok: true }));

await registerRoutes(server, {
  readEvents: () => eventLog.readAll(),
  appendEvent: (event) => eventLog.append(event),
  now: () => new Date().toISOString()
});

const port = Number(process.env.PORT ?? 4317);
const host = process.env.HOST ?? "127.0.0.1";

await server.listen({ host, port });
```

- [ ] **Step 5: Run HTTP tests**

Run: `pnpm --filter @aster/server test -- http.test.ts`

Expected: PASS.

- [ ] **Step 6: Run server lint**

Run: `pnpm --filter @aster/server lint`

Expected: PASS.

- [ ] **Step 7: Commit HTTP API**

```bash
git add apps/server/src/http apps/server/src/index.ts apps/server/tests/http.test.ts
git commit -m "feat: add Aster HTTP API"
```

## Task 9: Web Workspace Views

**Files:**
- Create: `apps/web/src/api.ts`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/styles.css`
- Create: `apps/web/src/components/Layout.tsx`
- Create: `apps/web/src/components/StatusBadge.tsx`
- Create: `apps/web/src/components/AgentPanel.tsx`
- Create: `apps/web/src/components/TaskTimeline.tsx`
- Create: `apps/web/src/views/OverviewView.tsx`
- Create: `apps/web/src/views/RunView.tsx`
- Create: `apps/web/src/views/ConversationView.tsx`
- Create: `apps/web/tests/App.test.tsx`

- [ ] **Step 1: Write web app test**

Create `apps/web/tests/App.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";

describe("App", () => {
  it("renders the three Aster workspace views", () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "总览" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "运行" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "会话" })).toBeInTheDocument();
    expect(screen.getByText("运行 #demo")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Add testing setup dependency**

Modify `apps/web/package.json` devDependencies to include:

```json
"@testing-library/jest-dom": "^6.6.3"
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @aster/web test -- App.test.tsx`

Expected: FAIL because the app still renders the scaffold screen and jest-dom is not configured.

- [ ] **Step 4: Implement API types**

Create `apps/web/src/api.ts`:

```ts
export type RunSummary = {
  id: string;
  goal: string;
  status: "running" | "completed" | "failed" | "needs_attention";
};

export type TaskSummary = {
  id: string;
  title: string;
  status: "proposed" | "approved" | "dispatched" | "completed" | "failed";
  owner_paths: string[];
};

export type AgentSummary = {
  id: string;
  role: "planner" | "reviewer" | "worker";
  status: "running" | "closed" | "interrupted";
};

export type DemoState = {
  run: RunSummary;
  tasks: TaskSummary[];
  agents: AgentSummary[];
};

export const demoState: DemoState = {
  run: { id: "demo", goal: "实现 Codex-first 多 agent 代码协作闭环", status: "running" },
  tasks: [
    { id: "task_planner", title: "拆解任务边界", status: "completed", owner_paths: ["docs/", "src/events/"] },
    { id: "task_worker_a", title: "实现事件日志", status: "dispatched", owner_paths: ["apps/server/src/events/"] },
    { id: "task_worker_b", title: "实现工作区管理", status: "proposed", owner_paths: ["apps/server/src/workspaces/"] }
  ],
  agents: [
    { id: "planner", role: "planner", status: "running" },
    { id: "reviewer", role: "reviewer", status: "running" },
    { id: "worker_a", role: "worker", status: "running" },
    { id: "worker_b", role: "worker", status: "closed" }
  ]
};
```

- [ ] **Step 5: Implement layout component**

Create `apps/web/src/components/Layout.tsx`:

```tsx
import { Bot, GitMerge, LayoutDashboard, MessageSquare } from "lucide-react";
import type { ReactNode } from "react";

type ViewId = "overview" | "run" | "conversation";

export function Layout(props: {
  activeView: ViewId;
  onViewChange: (view: ViewId) => void;
  children: ReactNode;
}) {
  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="brand">
          <Bot aria-hidden="true" size={20} />
          <span>Aster</span>
        </div>
        <nav className="nav">
          <button className={props.activeView === "overview" ? "active" : ""} onClick={() => props.onViewChange("overview")}>
            <LayoutDashboard size={17} aria-hidden="true" />
            总览
          </button>
          <button className={props.activeView === "run" ? "active" : ""} onClick={() => props.onViewChange("run")}>
            <GitMerge size={17} aria-hidden="true" />
            运行
          </button>
          <button className={props.activeView === "conversation" ? "active" : ""} onClick={() => props.onViewChange("conversation")}>
            <MessageSquare size={17} aria-hidden="true" />
            会话
          </button>
        </nav>
      </aside>
      <section className="content">{props.children}</section>
    </div>
  );
}
```

- [ ] **Step 6: Implement reusable components**

Create `apps/web/src/components/StatusBadge.tsx`:

```tsx
export function StatusBadge(props: { status: string }) {
  return <span className={`status status-${props.status}`}>{props.status}</span>;
}
```

Create `apps/web/src/components/AgentPanel.tsx`:

```tsx
import type { AgentSummary } from "../api";
import { StatusBadge } from "./StatusBadge";

export function AgentPanel(props: { agent: AgentSummary }) {
  return (
    <article className="agent-panel">
      <header>
        <strong>{props.agent.id}</strong>
        <StatusBadge status={props.agent.status} />
      </header>
      <p>{props.agent.role}</p>
    </article>
  );
}
```

Create `apps/web/src/components/TaskTimeline.tsx`:

```tsx
import type { TaskSummary } from "../api";
import { StatusBadge } from "./StatusBadge";

export function TaskTimeline(props: { tasks: TaskSummary[] }) {
  return (
    <div className="timeline">
      {props.tasks.map((task) => (
        <article className="task-row" key={task.id}>
          <div>
            <strong>{task.title}</strong>
            <p>{task.owner_paths.join(", ")}</p>
          </div>
          <StatusBadge status={task.status} />
        </article>
      ))}
    </div>
  );
}
```

- [ ] **Step 7: Implement three views**

Create `apps/web/src/views/OverviewView.tsx`:

```tsx
import type { DemoState } from "../api";
import { AgentPanel } from "../components/AgentPanel";
import { StatusBadge } from "../components/StatusBadge";

export function OverviewView(props: { state: DemoState }) {
  return (
    <div className="view-grid">
      <section className="panel wide">
        <header className="panel-header">
          <h1>总览</h1>
          <StatusBadge status={props.state.run.status} />
        </header>
        <p className="muted">运行 #{props.state.run.id}</p>
        <h2>{props.state.run.goal}</h2>
      </section>
      <section className="panel">
        <h2>Agent 状态</h2>
        <div className="agent-grid">
          {props.state.agents.map((agent) => (
            <AgentPanel agent={agent} key={agent.id} />
          ))}
        </div>
      </section>
    </div>
  );
}
```

Create `apps/web/src/views/RunView.tsx`:

```tsx
import type { DemoState } from "../api";
import { TaskTimeline } from "../components/TaskTimeline";

export function RunView(props: { state: DemoState }) {
  return (
    <div className="view-grid">
      <section className="panel wide">
        <p className="muted">运行 #{props.state.run.id}</p>
        <h1>{props.state.run.goal}</h1>
      </section>
      <section className="panel wide">
        <h2>任务时间线</h2>
        <TaskTimeline tasks={props.state.tasks} />
      </section>
    </div>
  );
}
```

Create `apps/web/src/views/ConversationView.tsx`:

```tsx
import type { DemoState } from "../api";

export function ConversationView(props: { state: DemoState }) {
  return (
    <div className="view-grid">
      <section className="panel wide">
        <p className="muted">worker_a</p>
        <h1>会话</h1>
        <div className="message-list">
          <p>请优先补齐事件日志测试。</p>
          <p>已收到，我会只修改 apps/server/src/events/。</p>
        </div>
        <label className="composer">
          <span>输入消息</span>
          <textarea defaultValue={`继续围绕 ${props.state.run.id} 执行`} />
        </label>
      </section>
    </div>
  );
}
```

- [ ] **Step 8: Replace App**

Replace `apps/web/src/App.tsx` with:

```tsx
import { useState } from "react";
import { demoState } from "./api";
import { Layout } from "./components/Layout";
import { ConversationView } from "./views/ConversationView";
import { OverviewView } from "./views/OverviewView";
import { RunView } from "./views/RunView";

type ViewId = "overview" | "run" | "conversation";

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("run");

  return (
    <Layout activeView={activeView} onViewChange={setActiveView}>
      {activeView === "overview" ? <OverviewView state={demoState} /> : null}
      {activeView === "run" ? <RunView state={demoState} /> : null}
      {activeView === "conversation" ? <ConversationView state={demoState} /> : null}
    </Layout>
  );
}
```

- [ ] **Step 9: Replace CSS**

Replace `apps/web/src/styles.css` with:

```css
:root {
  color: #171717;
  background: #f6f7f8;
  font-family: "PingFang SC", "Noto Sans SC", system-ui, sans-serif;
}

body {
  margin: 0;
}

button,
textarea {
  font: inherit;
}

.workspace {
  display: grid;
  grid-template-columns: 236px 1fr;
  min-height: 100vh;
}

.sidebar {
  border-right: 1px solid #e5e7eb;
  background: #ffffff;
  padding: 18px 14px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  margin-bottom: 22px;
}

.nav {
  display: grid;
  gap: 6px;
}

.nav button {
  display: flex;
  align-items: center;
  gap: 9px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  padding: 10px 11px;
  color: #4b5563;
  cursor: pointer;
}

.nav button.active,
.nav button:hover {
  background: #eef2ff;
  color: #1f2937;
}

.content {
  padding: 24px;
}

.view-grid {
  display: grid;
  grid-template-columns: 1.1fr 0.9fr;
  gap: 16px;
}

.panel {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 18px;
}

.panel.wide {
  grid-column: 1 / -1;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

h1,
h2,
p {
  margin-top: 0;
}

h1 {
  font-size: 24px;
  line-height: 1.3;
}

h2 {
  font-size: 16px;
}

.muted {
  color: #6b7280;
}

.agent-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.agent-panel,
.task-row {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 12px;
}

.agent-panel header,
.task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.status {
  border-radius: 999px;
  background: #f3f4f6;
  color: #4b5563;
  padding: 4px 8px;
  font-size: 12px;
}

.status-running,
.status-dispatched {
  background: #ecfdf5;
  color: #047857;
}

.status-failed,
.status-needs_attention {
  background: #fef2f2;
  color: #b91c1c;
}

.timeline,
.message-list {
  display: grid;
  gap: 10px;
}

.message-list p {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 12px;
}

.composer {
  display: grid;
  gap: 8px;
  margin-top: 16px;
}

.composer textarea {
  min-height: 120px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  padding: 10px;
}

@media (max-width: 800px) {
  .workspace {
    grid-template-columns: 1fr;
  }

  .sidebar {
    border-right: 0;
    border-bottom: 1px solid #e5e7eb;
  }

  .nav {
    grid-template-columns: repeat(3, 1fr);
  }

  .view-grid,
  .agent-grid {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 10: Configure Vitest jest-dom**

Create `apps/web/tests/setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
```

Modify `apps/web/tsconfig.json` to include setup files automatically by adding this file to `include`:

```json
"include": ["src/**/*.ts", "src/**/*.tsx", "tests/**/*.ts", "tests/**/*.tsx"]
```

Modify `apps/web/package.json` test script:

```json
"test": "vitest run --environment jsdom --setupFiles tests/setup.ts"
```

- [ ] **Step 11: Run web tests**

Run: `pnpm --filter @aster/web test -- App.test.tsx`

Expected: PASS.

- [ ] **Step 12: Run web build**

Run: `pnpm --filter @aster/web build`

Expected: PASS.

- [ ] **Step 13: Commit web views**

```bash
git add apps/web
git commit -m "feat: add Aster workspace views"
```

## Task 10: End-To-End Verification And Documentation

**Files:**
- Create: `docs/verification.md`
- Modify: `README.md`

- [ ] **Step 1: Create README**

Create `README.md`:

```md
# Aster

Aster is a local Codex-first multi-agent workspace for code engineering collaboration.

## Development

Install dependencies:

```bash
pnpm install
```

Run tests:

```bash
pnpm test
```

Run the server:

```bash
pnpm dev:server
```

Run the web app:

```bash
pnpm dev:web
```

## Architecture

The design spec is in `docs/superpowers/specs/2026-04-24-aster-codex-first-design.md`.
```

- [ ] **Step 2: Create verification doc**

Create `docs/verification.md`:

```md
# Verification

Run the full verification suite before claiming a milestone is complete.

```bash
pnpm lint
pnpm test
pnpm build
```

For runtime tasks that call Codex, use injected command runners in tests. Do not require live Codex CLI calls in unit tests.
```

- [ ] **Step 3: Run full verification**

Run: `pnpm lint`

Expected: PASS.

Run: `pnpm test`

Expected: PASS.

Run: `pnpm build`

Expected: PASS.

- [ ] **Step 4: Commit docs**

```bash
git add README.md docs/verification.md
git commit -m "docs: add development verification guide"
```

## Self-Review

Spec coverage:

- Codex-first execution: Task 4.
- Event log and derived state: Task 2.
- Git worktree and temporary copies: Task 3.
- Artifact collection: Task 5.
- Merge governance: Task 6.
- Ops deterministic orchestration: Task 7.
- HTTP API for UI state and user messages: Task 8.
- Three-view UI: Task 9.
- Milestone verification docs: Task 10.

Known gap intentionally left for later milestones:

- Real Planner and Reviewer prompt workflows are not fully implemented in this first plan. Task 7 creates the Ops surface that later tasks can use; M2 should add Planner/Reviewer session templates and review loops after M1 is stable.
- True multi-worker parallel dispatch is not fully implemented in this first plan. The event and Ops model supports it; M3 should add queueing and concurrency control after single-worker flow passes.
- Conversation intervention is represented by message events and UI in this first plan. M4 should connect messages to live Codex sessions after dispatch and merge flows are reliable.

Placeholder scan result:

- The plan was checked for incomplete-step markers and no actionable task step contains one.

Type consistency:

- `AsterEvent`, `AsterState`, `TaskState`, `AgentState`, `WorkspaceState`, `ArtifactState`, and `MergeDecisionState` are defined in Task 2 and referenced consistently by later tasks.
- `RunCommand` is defined in Task 3 and reused by artifact and merge services.
- `EngineAdapter`, `StartSessionInput`, and `SessionHandle` are defined in Task 4 and used by `CodexAdapter`.
