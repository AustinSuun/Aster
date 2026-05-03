import type { AgentSummary } from "../api";
import { StatusBadge } from "./StatusBadge";

const roleLabels: Record<AgentSummary["role"], string> = {
  manager: "管理",
  planner: "规划",
  reviewer: "审查",
  worker: "执行"
};

export function AgentPanel(props: { agent: AgentSummary }) {
  return (
    <article className="agent-panel">
      <header className="agent-panel__header">
        <div>
          <span className="eyebrow">{roleLabels[props.agent.role]}</span>
          <h3>{props.agent.id}</h3>
        </div>
        <StatusBadge status={props.agent.status} />
      </header>
      <p>{props.agent.currentTask}</p>
    </article>
  );
}
