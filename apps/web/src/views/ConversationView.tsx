import type { DemoState } from "../api";

export function ConversationView(props: { state: DemoState }) {
  return (
    <div className="conversation-view">
      <section className="panel chat-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">worker_a</span>
            <h1>会话</h1>
          </div>
          <span className="chat-context">运行 #{props.state.run.id}</span>
        </div>

        <div className="message-list">
          {props.state.messages.map((message) => (
            <article className={`message message--${message.tone}`} key={message.id}>
              <header>
                <strong>{message.author}</strong>
                <span>{message.time}</span>
              </header>
              <p>{message.body}</p>
            </article>
          ))}
        </div>

        <label className="composer">
          <span>输入消息</span>
          <textarea defaultValue={`继续围绕 ${props.state.run.id} 执行，完成后汇报测试结果。`} />
        </label>
      </section>
    </div>
  );
}
