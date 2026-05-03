import type {
  AgentState,
  AsterEvent,
  AsterState,
  ArtifactState,
  ChannelKind,
  MergeDecisionState,
  MessageIntent,
  MessageSource,
  MessageState,
  MessageVisibility,
  RunState,
  TaskState,
  ThreadState,
  WakeIntent,
  WakeRequestState,
  WakeRoute,
  WakeStatus,
  WorkspaceState
} from "./types";

const emptyState = (): AsterState => ({
  runs: {},
  tasks: {},
  agents: {},
  workspaces: {},
  messages: {},
  threads: {},
  wakeRequests: {},
  artifacts: {},
  mergeDecisions: {}
});

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const stringValue = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const optionalString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

const channelKind = (value: unknown, fallback: ChannelKind = "run"): ChannelKind =>
  oneOf(value, ["dm", "task", "run", "management"], fallback);

const messageSource = (value: unknown): MessageSource => oneOf(value, ["user", "agent", "manager"], "user");

const messageVisibility = (value: unknown): MessageVisibility => oneOf(value, ["public", "management"], "public");

const messageIntent = (value: unknown): MessageIntent =>
  oneOf(value, ["chat", "collaborate", "structure_change", "task_update_request"], "chat");

const wakeIntent = (value: unknown, fallback: WakeIntent = "collaborate"): WakeIntent =>
  oneOf(value, ["collaborate", "structure_change", "task_update_request"], fallback);

const wakeRoute = (value: unknown, fallback: WakeRoute = "management"): WakeRoute =>
  oneOf(value, ["auto", "management"], fallback);

const wakeStatus = (value: unknown, fallback: WakeStatus = "requested"): WakeStatus =>
  oneOf(value, ["requested", "pending_management", "approved", "rejected", "executed", "expired"], fallback);

const wakeExecutionMode = (value: unknown): WakeRequestState["execution_mode"] | undefined =>
  value === "spawned" || value === "resumed" ? value : undefined;

const agentRole = (value: unknown): AgentState["role"] =>
  oneOf(value, ["manager", "planner", "reviewer", "worker"], "worker");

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

const wakeStatusFromEvent = (event: AsterEvent, previous?: WakeRequestState): WakeStatus => {
  if (event.type === "wake.routed") {
    return wakeStatus(event.payload.status, previous?.status ?? "requested");
  }
  if (event.type === "wake.approved") {
    return "approved";
  }
  if (event.type === "wake.rejected") {
    return "rejected";
  }
  if (event.type === "wake.executed") {
    return "executed";
  }
  return "requested";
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

    if (event.type === "agent.resumed" && event.agent_id) {
      const agent = state.agents[event.agent_id];
      if (agent) {
        agent.status = "running";
        agent.updated_at = event.ts;
      } else {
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

    if (event.type === "message.appended" && event.message_id) {
      const channel_kind = channelKind(event.payload.channel_kind);
      const visibility = messageVisibility(event.payload.visibility);
      const thread_id = stringValue(event.payload.thread_id, `run:${event.run_id}`);

      state.messages[event.message_id] = {
        id: event.message_id,
        run_id: event.run_id,
        task_id: event.task_id,
        agent_id: event.agent_id,
        content: stringValue(event.payload.content),
        source: messageSource(event.payload.source),
        channel_kind,
        visibility,
        mentions: stringArray(event.payload.mentions),
        intent: messageIntent(event.payload.intent),
        thread_id,
        created_at: event.ts,
        updated_at: event.ts
      } satisfies MessageState;

      const thread = state.threads[thread_id] ?? {
        id: thread_id,
        run_id: event.run_id,
        task_id: event.task_id,
        channel_kind,
        visibility,
        message_ids: [],
        updated_at: event.ts
      };
      if (!thread.message_ids.includes(event.message_id)) {
        thread.message_ids.push(event.message_id);
      }
      thread.updated_at = event.ts;
      state.threads[thread_id] = thread satisfies ThreadState;
    }

    if (
      (event.type === "wake.requested" ||
        event.type === "wake.routed" ||
        event.type === "wake.approved" ||
        event.type === "wake.rejected" ||
        event.type === "wake.executed") &&
      event.wake_id
    ) {
      const previous = state.wakeRequests[event.wake_id];
      const executionMode = wakeExecutionMode(event.payload.execution_mode);
      state.wakeRequests[event.wake_id] = {
        id: event.wake_id,
        run_id: event.run_id,
        task_id: event.task_id ?? previous?.task_id,
        source_message_id: stringValue(event.payload.source_message_id, previous?.source_message_id),
        source_channel_kind: channelKind(event.payload.source_channel_kind, previous?.source_channel_kind),
        source_agent_id: optionalString(event.payload.source_agent_id) ?? previous?.source_agent_id,
        target_agent_id: stringValue(event.payload.target_agent_id, previous?.target_agent_id),
        intent: wakeIntent(event.payload.intent, previous?.intent),
        route: wakeRoute(event.payload.route, previous?.route),
        reason: stringValue(event.payload.reason, previous?.reason),
        status: wakeStatusFromEvent(event, previous),
        approver_agent_id: optionalString(event.payload.approver_agent_id) ?? previous?.approver_agent_id,
        reject_reason: optionalString(event.payload.reject_reason) ?? previous?.reject_reason,
        execution_mode: executionMode ?? previous?.execution_mode,
        updated_at: event.ts
      } satisfies WakeRequestState;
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
