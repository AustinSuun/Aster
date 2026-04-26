import type { DemoState } from "../api";
import { StatusBadge } from "../components/StatusBadge";
import { TaskTimeline } from "../components/TaskTimeline";

export function RunView(props: { state: DemoState }) {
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
      </div>
    </div>
  );
}
