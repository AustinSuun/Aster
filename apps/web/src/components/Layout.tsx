import { Bot, GitBranch, LayoutDashboard, MessageSquare } from "lucide-react";
import type { ReactNode } from "react";

export type ViewId = "overview" | "run" | "conversation";

const views: Array<{ id: ViewId; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "总览", icon: LayoutDashboard },
  { id: "run", label: "运行", icon: GitBranch },
  { id: "conversation", label: "会话", icon: MessageSquare }
];

export function Layout(props: {
  activeView: ViewId;
  onViewChange: (view: ViewId) => void;
  children: ReactNode;
}) {
  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="brand" aria-label="Aster">
          <span className="brand__mark">
            <Bot aria-hidden="true" size={20} />
          </span>
          <div>
            <strong>Aster</strong>
            <span>本地协作工作台</span>
          </div>
        </div>
        <nav className="nav" aria-label="工作区视图">
          {views.map((view) => {
            const Icon = view.icon;

            return (
              <button
                aria-pressed={props.activeView === view.id}
                className={props.activeView === view.id ? "active" : ""}
                key={view.id}
                onClick={() => props.onViewChange(view.id)}
                type="button"
              >
                <Icon size={18} aria-hidden="true" />
                {view.label}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-card">
          <span className="eyebrow">本地模式</span>
          <p>所有 agent 状态来自 demo 投影，后续可替换为服务端 API。</p>
        </div>
      </aside>
      <main className="content">{props.children}</main>
    </div>
  );
}
