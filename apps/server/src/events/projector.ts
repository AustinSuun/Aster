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

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

const agentRole = (value: unknown): AgentState["role"] =>
  oneOf(value, ["planner", "reviewer", "worker"], "worker");

const workspaceKind = (value: unknown): WorkspaceState["kind"] =>
  oneOf(value, ["git-worktree", "temp-copy"], "temp-copy");

const verificationStatus = (value: unknown): ArtifactState["verification_status"] =>
  oneOf(value, ["passed", "failed", "not_run"], "not_run");

const taskStatusFromEventType = (eventType: AsterEvent["type"]): TaskState["status"] | undefined => {
  if (eventType === "task.approved") {
    return "approved";
  }
  if (eventType === "task.dispatched") {
    return "dispatched";
  }
  if (eventType === "task.completed") {
    return "completed";
  }
  if (eventType === "task.failed") {
    return "failed";
  }
  return undefined;
};

const mergeDecisionFromEventType = (eventType: AsterEvent["type"]): MergeDecisionState["decision"] | undefined => {
  if (eventType === "merge.applied") {
    return "apply";
  }
  if (eventType === "merge.rejected") {
    return "reject";
  }
  if (eventType === "merge.redispatched") {
    return "redispatch";
  }
  return undefined;
};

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
      const status = taskStatusFromEventType(event.type);
      if (task) {
        task.status = status ?? task.status;
        task.updated_at = event.ts;
      }
    }

    if (event.type === "agent.spawned" && event.agent_id) {
      state.agents[event.agent_id] = {
        id: event.agent_id,
        run_id: event.run_id,
        task_id: event.task_id,
        role: agentRole(event.payload.role),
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
        kind: workspaceKind(event.payload.kind),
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
        verification_status: verificationStatus(event.payload.verification_status),
        updated_at: event.ts
      } satisfies ArtifactState;
    }

    if (
      (event.type === "merge.applied" || event.type === "merge.rejected" || event.type === "merge.redispatched") &&
      event.decision_id &&
      event.artifact_id
    ) {
      const decision = mergeDecisionFromEventType(event.type);
      state.mergeDecisions[event.decision_id] = {
        id: event.decision_id,
        run_id: event.run_id,
        task_id: event.task_id,
        artifact_id: event.artifact_id,
        decision: decision ?? "reject",
        reason: stringValue(event.payload.reason),
        updated_at: event.ts
      } satisfies MergeDecisionState;
    }
  }

  return state;
}
