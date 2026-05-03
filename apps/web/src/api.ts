export type RunStatus = "running" | "completed" | "failed" | "needs_attention";

export type TaskStatus = "proposed" | "approved" | "dispatched" | "completed" | "failed";

export type AgentStatus = "running" | "closed" | "interrupted";

export type AgentRole = "planner" | "reviewer" | "worker" | "manager";

export type ChannelKind = "dm" | "task" | "run" | "management";

export type MessageIntent = "chat" | "collaborate" | "structure_change" | "task_update_request";

export type WakeStatus = "requested" | "pending_management" | "approved" | "rejected" | "executed" | "expired";

export type RunSummary = {
  id: string;
  goal: string;
  status: RunStatus;
  branch: string;
  updatedAt: string;
};

export type TaskSummary = {
  id: string;
  title: string;
  status: TaskStatus;
  owner_paths: string[];
  agentId: string;
  summary: string;
};

export type AgentSummary = {
  id: string;
  role: AgentRole;
  status: AgentStatus;
  currentTask: string;
};

export type ChannelSummary = {
  id: string;
  label: string;
  kind: ChannelKind;
  messageCount: number;
  active: boolean;
};

export type WakeRequestSummary = {
  id: string;
  targetAgentId: string;
  status: WakeStatus;
  intent: Exclude<MessageIntent, "chat">;
  reason: string;
  sourceMessageId: string;
};

export type ConversationMessage = {
  id: string;
  threadId: string;
  author: string;
  tone: "user" | "agent";
  body: string;
  time: string;
  intent: MessageIntent;
  mentions: string[];
  wakeStatus?: WakeStatus;
};

export type DemoState = {
  run: RunSummary;
  tasks: TaskSummary[];
  agents: AgentSummary[];
  channels: ChannelSummary[];
  wakeRequests: WakeRequestSummary[];
  messages: ConversationMessage[];
};

export const demoState: DemoState = {
  run: {
    id: "demo",
    goal: "实现 Codex-first 多 agent 代码协作闭环",
    status: "running",
    branch: "feature/aster-web-workspace-views",
    updatedAt: "10:48"
  },
  tasks: [
    {
      id: "task_planner",
      title: "拆解任务边界",
      status: "completed",
      owner_paths: ["docs/", "src/events/"],
      agentId: "planner",
      summary: "确认任务边界、验收口径与文件所有权。"
    },
    {
      id: "task_worker_a",
      title: "实现事件日志",
      status: "dispatched",
      owner_paths: ["apps/server/src/events/"],
      agentId: "worker_a",
      summary: "正在补齐 JSONL 写入、读取和状态投影测试。"
    },
    {
      id: "task_worker_b",
      title: "实现工作区管理",
      status: "proposed",
      owner_paths: ["apps/server/src/workspaces/"],
      agentId: "worker_b",
      summary: "等待批准后创建隔离 worktree。"
    }
  ],
  agents: [
    { id: "planner", role: "planner", status: "running", currentTask: "维护任务计划与上下文" },
    { id: "reviewer", role: "reviewer", status: "running", currentTask: "审查跨 agent 变更风险" },
    { id: "worker_a", role: "worker", status: "running", currentTask: "事件日志实现" },
    { id: "worker_b", role: "worker", status: "closed", currentTask: "等待调度" }
  ],
  channels: [
    { id: "run:demo", label: "运行公共频道", kind: "run", messageCount: 1, active: false },
    { id: "task:task_worker_a", label: "任务 task_worker_a", kind: "task", messageCount: 2, active: true },
    { id: "dm:demo:controller:worker_a", label: "私聊 worker_a", kind: "dm", messageCount: 1, active: false },
    { id: "management:demo", label: "管理频道", kind: "management", messageCount: 1, active: false }
  ],
  wakeRequests: [
    {
      id: "wake_worker_b",
      targetAgentId: "worker_b",
      status: "pending_management",
      intent: "collaborate",
      reason: "群聊中明确 @worker_b，需要管理层批准唤醒。",
      sourceMessageId: "msg_3"
    },
    {
      id: "wake_reviewer",
      targetAgentId: "reviewer",
      status: "approved",
      intent: "collaborate",
      reason: "reviewer 已经确认协作请求。",
      sourceMessageId: "msg_3"
    }
  ],
  messages: [
    {
      id: "msg_1",
      threadId: "task:task_worker_a",
      author: "controller",
      tone: "user",
      body: "请优先补齐事件日志测试，并保持文件所有权边界。",
      time: "10:32",
      intent: "task_update_request",
      mentions: ["worker_a"]
    },
    {
      id: "msg_2",
      threadId: "run:demo",
      author: "worker_a",
      tone: "agent",
      body: "已收到。我会只修改 apps/server/src/events/，先写失败测试再实现。",
      time: "10:34",
      intent: "collaborate",
      mentions: []
    },
    {
      id: "msg_3",
      threadId: "task:task_worker_a",
      author: "reviewer",
      tone: "agent",
      body: "当前风险是投影状态与事件类型脱节。建议拉起 @worker_b 与 @reviewer 协同覆盖状态断言，其中 @worker_b 继续走管理审批。",
      time: "10:41",
      intent: "collaborate",
      mentions: ["worker_b", "reviewer"],
      wakeStatus: "pending_management"
    },
    {
      id: "msg_4",
      threadId: "dm:demo:controller:worker_a",
      author: "controller",
      tone: "user",
      body: "你完成事件日志后，先不要跨到工作区管理任务。",
      time: "10:43",
      intent: "chat",
      mentions: ["worker_a"]
    },
    {
      id: "msg_5",
      threadId: "management:demo",
      author: "planner",
      tone: "agent",
      body: "已收到唤醒申请，等待管理层对 worker_b 的协作请求做出审批。",
      time: "10:45",
      intent: "structure_change",
      mentions: ["worker_b"]
    }
  ]
};
