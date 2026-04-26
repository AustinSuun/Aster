import type { TaskSummary } from "../api";
import { StatusBadge } from "./StatusBadge";

export function TaskTimeline(props: { tasks: TaskSummary[] }) {
  return (
    <div className="timeline">
      {props.tasks.map((task, index) => (
        <article className="task-row" key={task.id}>
          <div className="task-row__marker" aria-hidden="true">
            {index + 1}
          </div>
          <div className="task-row__body">
            <div className="task-row__title">
              <div>
                <span className="eyebrow">{task.agentId}</span>
                <h3>{task.title}</h3>
              </div>
              <StatusBadge status={task.status} />
            </div>
            <p>{task.summary}</p>
            <div className="path-list">
              {task.owner_paths.map((path) => (
                <span key={path}>{path}</span>
              ))}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
