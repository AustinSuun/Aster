import type { DemoState } from "../api";
import { AgentPanel } from "../components/AgentPanel";
import { StatusBadge } from "../components/StatusBadge";
import { TaskTimeline } from "../components/TaskTimeline";

export function OverviewView(props: { state: DemoState }) {
  const completedTasks = props.state.tasks.filter((task) => task.status === "completed").length;
  const activeAgents = props.state.agents.filter((agent) => agent.status === "running").length;

  return (
    <div className="view-stack">
      <section className="hero-card">
        <div>
          <span className="eyebrow">总览</span>
          <h1>{props.state.run.goal}</h1>
          <p>运行 #{props.state.run.id}</p>
        </div>
        <StatusBadge status={props.state.run.status} />
      </section>

      <section className="metric-grid" aria-label="运行指标">
        <article className="metric-card">
          <span>活跃 Agent</span>
          <strong>{activeAgents}</strong>
        </article>
        <article className="metric-card">
          <span>任务进度</span>
          <strong>
            {completedTasks}/{props.state.tasks.length}
          </strong>
        </article>
        <article className="metric-card">
          <span>目标分支</span>
          <strong>{props.state.run.branch}</strong>
        </article>
      </section>

      <div className="view-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <span className="eyebrow">Agents</span>
              <h2>协作席位</h2>
            </div>
          </div>
          <div className="agent-grid">
            {props.state.agents.map((agent) => (
              <AgentPanel agent={agent} key={agent.id} />
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <span className="eyebrow">Tasks</span>
              <h2>任务流</h2>
            </div>
          </div>
          <TaskTimeline tasks={props.state.tasks} />
        </section>
      </div>
    </div>
  );
}
