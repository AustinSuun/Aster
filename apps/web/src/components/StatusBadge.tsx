import type { AgentStatus, RunStatus, TaskStatus } from "../api";

type Status = RunStatus | TaskStatus | AgentStatus;

const statusLabels: Record<Status, string> = {
  approved: "已批准",
  closed: "已关闭",
  completed: "已完成",
  dispatched: "执行中",
  failed: "失败",
  interrupted: "已中断",
  needs_attention: "需关注",
  proposed: "待确认",
  running: "运行中"
};

export function StatusBadge(props: { status: Status }) {
  return <span className={`status status-${props.status}`}>{statusLabels[props.status]}</span>;
}
