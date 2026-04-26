export type RunStatus = "running" | "completed" | "failed" | "needs_attention";

export type TaskStatus = "proposed" | "approved" | "dispatched" | "completed" | "failed";

export type AgentStatus = "running" | "closed" | "interrupted";

export type AgentRole = "planner" | "reviewer" | "worker";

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

export type ConversationMessage = {
  id: string;
  author: string;
  tone: "user" | "agent";
  body: string;
  time: string;
};

export type DemoState = {
  run: RunSummary;
  tasks: TaskSummary[];
  agents: AgentSummary[];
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
  messages: [
    {
      id: "msg_1",
      author: "controller",
      tone: "user",
      body: "请优先补齐事件日志测试，并保持文件所有权边界。",
      time: "10:32"
    },
    {
      id: "msg_2",
      author: "worker_a",
      tone: "agent",
      body: "已收到。我会只修改 apps/server/src/events/，先写失败测试再实现。",
      time: "10:34"
    },
    {
      id: "msg_3",
      author: "reviewer",
      tone: "agent",
      body: "当前风险是投影状态与事件类型脱节，建议把状态断言覆盖完整。",
      time: "10:41"
    }
  ]
};
