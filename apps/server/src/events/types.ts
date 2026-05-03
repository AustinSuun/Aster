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
  | "wake.requested"
  | "wake.routed"
  | "wake.approved"
  | "wake.rejected"
  | "wake.executed"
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
  message_id?: string;
  wake_id?: string;
  workspace_id?: string;
  artifact_id?: string;
  decision_id?: string;
  payload: Record<string, unknown>;
};

export type MessageSource = "user" | "agent" | "manager";
export type ChannelKind = "dm" | "task" | "run" | "management";
export type MessageVisibility = "public" | "management";
export type MessageIntent = "chat" | "collaborate" | "structure_change" | "task_update_request";
export type WakeIntent = Exclude<MessageIntent, "chat">;
export type WakeRoute = "auto" | "management";
export type WakeStatus = "requested" | "pending_management" | "approved" | "rejected" | "executed" | "expired";

export type MessageState = {
  id: string;
  run_id: string;
  task_id?: string;
  agent_id?: string;
  content: string;
  source: MessageSource;
  channel_kind: ChannelKind;
  visibility: MessageVisibility;
  mentions: string[];
  intent: MessageIntent;
  thread_id: string;
  created_at: string;
  updated_at: string;
};

export type ThreadState = {
  id: string;
  run_id: string;
  task_id?: string;
  channel_kind: ChannelKind;
  visibility: MessageVisibility;
  message_ids: string[];
  updated_at: string;
};

export type WakeRequestState = {
  id: string;
  run_id: string;
  task_id?: string;
  source_message_id: string;
  source_channel_kind: ChannelKind;
  source_agent_id?: string;
  target_agent_id: string;
  intent: WakeIntent;
  route: WakeRoute;
  reason: string;
  status: WakeStatus;
  approver_agent_id?: string;
  reject_reason?: string;
  execution_mode?: "spawned" | "resumed";
  updated_at: string;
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
  role: "manager" | "planner" | "reviewer" | "worker";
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
  messages: Record<string, MessageState>;
  threads: Record<string, ThreadState>;
  wakeRequests: Record<string, WakeRequestState>;
  artifacts: Record<string, ArtifactState>;
  mergeDecisions: Record<string, MergeDecisionState>;
};
