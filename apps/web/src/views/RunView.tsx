import type { DemoState } from "../api";
import { StatusBadge } from "../components/StatusBadge";
import { TaskTimeline } from "../components/TaskTimeline";

export function RunView(props: { state: DemoState }) {
  const pendingWakes = props.state.wakeRequests.filter((wake) => wake.status === "pending_management");
  const recentWake = [...props.state.wakeRequests].reverse().find(
    (wake) =>
      wake.status === "approved" ||
      wake.status === "rejected" ||
      wake.status === "executed" ||
      wake.status === "expired"
  );

  return (
    <div className="view-stack">
      <section className="hero-card hero-card--run">
        <div>
          <span className="eyebrow">当前运行</span>
          <h1>运行 #{props.state.run.id}</h1>
          <p>{props.state.run.goal}</p>
        </div>
        <div className="run-meta">
          <StatusBadge status={props.state.run.status} />
          <span>更新于 {props.state.run.updatedAt}</span>
        </div>
      </section>

      <div className="view-grid view-grid--run">
        <section className="panel panel--large">
          <div className="panel-header">
            <div>
              <span className="eyebrow">Timeline</span>
              <h2>任务时间线</h2>
            </div>
            <span className="panel-count">{props.state.tasks.length} 项</span>
          </div>
          <TaskTimeline tasks={props.state.tasks} />
        </section>

        <div className="run-side-stack">
          <aside className="panel run-side">
            <span className="eyebrow">执行边界</span>
            <h2>文件所有权</h2>
            <p>每个 worker 只处理已分配路径，避免并行编辑冲突。</p>
            <div className="path-list path-list--stacked">
              {props.state.tasks.flatMap((task) =>
                task.owner_paths.map((path) => <span key={`${task.id}-${path}`}>{path}</span>)
              )}
            </div>
          </aside>

          <aside className="panel run-side">
            <span className="eyebrow">Conversation</span>
            <h2>会话影响</h2>
            <p>
              当前运行共有 {props.state.messages.length} 条协作消息，{pendingWakes.length} 条唤醒需要管理层处理。
            </p>
            <div className="wake-decision">
              <span>最近唤醒决策</span>
              <strong>{recentWake ? `@${recentWake.targetAgentId}` : "无"}</strong>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
