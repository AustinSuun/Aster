import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleDot,
  GitBranch,
  GitPullRequestArrow,
  Hash,
  Send,
  ShieldAlert,
  UserRound,
  X
} from "lucide-react";
import type { ChannelKind, DemoState, MessageIntent, WakeStatus } from "../api";

const channelIcons: Record<ChannelKind, typeof Hash> = {
  dm: UserRound,
  task: CircleDot,
  run: GitBranch,
  management: ShieldAlert
};

const intentLabels: Record<MessageIntent, string> = {
  chat: "仅讨论",
  collaborate: "协作",
  structure_change: "结构调整",
  task_update_request: "任务变更"
};

const wakeLabels: Record<WakeStatus, string> = {
  requested: "已请求",
  pending_management: "待管理审批",
  approved: "已批准",
  rejected: "已拒绝",
  executed: "已执行",
  expired: "已过期"
};

const getActiveChannelId = (state: DemoState) =>
  state.channels.find((channel) => channel.active)?.id ?? state.channels[0]?.id ?? "";

const getWakeStatusById = (wakeRequests: DemoState["wakeRequests"]) =>
  wakeRequests.reduce<Record<string, WakeStatus>>((statuses, wake) => {
    statuses[wake.id] = wake.status;
    return statuses;
  }, {});

const getWakeRequestsByMessageId = (wakeRequests: DemoState["wakeRequests"]) =>
  wakeRequests.reduce<Record<string, DemoState["wakeRequests"]>>((requestsByMessageId, wake) => {
    requestsByMessageId[wake.sourceMessageId] = [...(requestsByMessageId[wake.sourceMessageId] ?? []), wake];
    return requestsByMessageId;
  }, {});

const createDraft = (channelLabel?: string) => `继续围绕 ${channelLabel ?? ""} 协作，完成后同步测试结果。`;

export function ConversationView(props: {
  state: DemoState;
  onWakeStatusChange?: (wakeId: string, status: Extract<WakeStatus, "approved" | "rejected">) => void;
}) {
  const [activeChannelId, setActiveChannelId] = useState(() => getActiveChannelId(props.state));
  const [wakeStatusOverrides, setWakeStatusOverrides] = useState<
    Record<string, Extract<WakeStatus, "approved" | "rejected">>
  >({});
  const previousExternalActiveChannelIdRef = useRef(getActiveChannelId(props.state));
  const previousWakeStatusByIdRef = useRef(getWakeStatusById(props.state.wakeRequests));
  const [draftsByChannelId, setDraftsByChannelId] = useState<Record<string, string>>(() => {
    const initialChannel = props.state.channels.find((channel) => channel.id === getActiveChannelId(props.state));
    return initialChannel ? { [initialChannel.id]: createDraft(initialChannel.label) } : {};
  });

  useEffect(() => {
    const nextExternalActiveChannelId = getActiveChannelId(props.state);
    const previousExternalActiveChannelId = previousExternalActiveChannelIdRef.current;

    setActiveChannelId((currentActiveChannelId) => {
      if (!props.state.channels.some((channel) => channel.id === currentActiveChannelId)) {
        return nextExternalActiveChannelId;
      }

      if (nextExternalActiveChannelId !== previousExternalActiveChannelId) {
        return nextExternalActiveChannelId;
      }

      return currentActiveChannelId;
    });

    previousExternalActiveChannelIdRef.current = nextExternalActiveChannelId;
  }, [props.state.channels]);

  useEffect(() => {
    if (props.onWakeStatusChange) {
      setWakeStatusOverrides((currentOverrides) => (Object.keys(currentOverrides).length ? {} : currentOverrides));
      previousWakeStatusByIdRef.current = getWakeStatusById(props.state.wakeRequests);
      return;
    }

    const nextWakeStatusById = getWakeStatusById(props.state.wakeRequests);
    const previousWakeStatusById = previousWakeStatusByIdRef.current;

    setWakeStatusOverrides((currentOverrides) => {
      let hasChanges = false;
      const nextOverrides: typeof currentOverrides = {};

      for (const [wakeId, statusOverride] of Object.entries(currentOverrides)) {
        const nextWakeStatus = nextWakeStatusById[wakeId];

        if (!nextWakeStatus) {
          hasChanges = true;
          continue;
        }

        if (previousWakeStatusById[wakeId] !== nextWakeStatus) {
          hasChanges = true;
          continue;
        }

        nextOverrides[wakeId] = statusOverride;
      }

      return hasChanges ? nextOverrides : currentOverrides;
    });

    previousWakeStatusByIdRef.current = nextWakeStatusById;
  }, [props.onWakeStatusChange, props.state.wakeRequests]);

  const messageCountByThreadId = props.state.messages.reduce<Record<string, number>>((counts, message) => {
    counts[message.threadId] = (counts[message.threadId] ?? 0) + 1;
    return counts;
  }, {});
  const wakeRequests = props.state.wakeRequests.map((wake) => ({
    ...wake,
    status: props.onWakeStatusChange ? wake.status : (wakeStatusOverrides[wake.id] ?? wake.status)
  }));
  const wakeRequestsByMessageId = getWakeRequestsByMessageId(wakeRequests);
  const activeChannel =
    props.state.channels.find((channel) => channel.id === activeChannelId) ?? props.state.channels[0];
  const activeMessages = props.state.messages.filter((message) => message.threadId === activeChannel?.id);
  const pendingWakes = wakeRequests.filter((wake) => wake.status === "pending_management");
  const draft = activeChannel ? (draftsByChannelId[activeChannel.id] ?? createDraft(activeChannel.label)) : "";
  const collaborationChannels = props.state.channels.filter((channel) => channel.kind !== "management");
  const managementChannels = props.state.channels.filter((channel) => channel.kind === "management");

  const updateWakeStatus = (wakeId: string, status: Extract<WakeStatus, "approved" | "rejected">) => {
    if (props.onWakeStatusChange) {
      props.onWakeStatusChange(wakeId, status);
      return;
    }

    setWakeStatusOverrides((currentOverrides) => ({ ...currentOverrides, [wakeId]: status }));
  };

  const renderChannelButton = (channel: DemoState["channels"][number]) => {
    const Icon = channelIcons[channel.kind];
    const hideCountFromName = channel.kind === "dm" || channel.kind === "management";
    const isActive = channel.id === activeChannel?.id;
    const messageCount = messageCountByThreadId[channel.id] ?? 0;

    return (
      <button
        aria-pressed={isActive}
        className={`conversation-channel ${isActive ? "conversation-channel--active" : ""}`}
        key={channel.id}
        onClick={() => setActiveChannelId(channel.id)}
        type="button"
      >
        <span className="conversation-channel__icon">
          <Icon aria-hidden="true" size={16} />
        </span>
        <span className="conversation-channel__body">
          <span className="conversation-channel__label">{channel.label}</span>
          <span aria-hidden="true" className="conversation-channel__kind">
            {channel.kind}
          </span>
        </span>
        <span
          aria-hidden={hideCountFromName}
          className="conversation-channel__count"
        >
          {messageCount}
        </span>
      </button>
    );
  };

  return (
    <div className="conversation-view">
      <section className="panel conversation-rail">
        <div className="panel-header conversation-rail__header">
          <div>
            <span className="eyebrow">协作频道</span>
            <h2>协作频道</h2>
          </div>
          <span className="panel-count">{props.state.channels.length}</span>
        </div>

        <div className="conversation-channel-groups">
          <section className="conversation-channel-group" aria-labelledby="conversation-collaboration-heading">
            <h3 className="conversation-channel-group__heading" id="conversation-collaboration-heading">
              协作频道
            </h3>
            <div className="conversation-channel-list">
              {collaborationChannels.map(renderChannelButton)}
            </div>
          </section>
          <section className="conversation-channel-group" aria-labelledby="conversation-management-heading">
            <h3 className="conversation-channel-group__heading" id="conversation-management-heading">
              管理频道
            </h3>
            <div className="conversation-channel-list">
              {managementChannels.map(renderChannelButton)}
            </div>
          </section>
        </div>
      </section>

      <section className="panel chat-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">会话</span>
            <h1>会话</h1>
          </div>
          <span className="chat-context">{activeChannel?.label}</span>
        </div>

        <div className="message-list">
          {activeMessages.map((message) => (
            <article className={`message message--${message.tone}`} key={message.id}>
              <header>
                <strong>{message.author}</strong>
                <span>{message.time}</span>
              </header>
              <p>{message.body}</p>
              <div className="message-meta">
                <span className="message-chip">{intentLabels[message.intent]}</span>
                {message.mentions.map((mention) => (
                  <span className="message-chip message-chip--mention" key={`${message.id}-${mention}`}>
                    @{mention}
                  </span>
                ))}
                {wakeRequestsByMessageId[message.id]?.length
                  ? wakeRequestsByMessageId[message.id].map((wake) => (
                      <span
                        className={`message-chip message-chip--wake message-chip--wake-${wake.status}`}
                        key={wake.id}
                      >
                        {wake.targetAgentId} 唤醒{wakeLabels[wake.status]}
                      </span>
                    ))
                  : (message.wakeStatus ? (
                      <span
                        className={`message-chip message-chip--wake message-chip--wake-${message.wakeStatus}`}
                      >
                        唤醒{wakeLabels[message.wakeStatus]}
                      </span>
                    ) : null)}
              </div>
            </article>
          ))}
        </div>

        <div className="composer">
          <label className="composer__field">
            <span>输入消息</span>
            <textarea
              onChange={(event) => {
                if (!activeChannel) {
                  return;
                }

                setDraftsByChannelId((currentDrafts) => ({
                  ...currentDrafts,
                  [activeChannel.id]: event.target.value
                }));
              }}
              value={draft}
            />
          </label>
          <div className="composer__actions">
            <label className="composer__select">
              <span className="sr-only">消息意图</span>
              <select defaultValue="collaborate">
                <option value="collaborate">协作</option>
                <option value="task_update_request">任务变更</option>
                <option value="structure_change">结构调整</option>
                <option value="chat">仅讨论</option>
              </select>
            </label>
            <button className="composer__send" type="button">
              <Send aria-hidden="true" size={16} />
              发送
            </button>
          </div>
        </div>
      </section>

      <section className="panel wake-panel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">唤醒队列</span>
            <h2>唤醒队列</h2>
          </div>
          <span className="panel-count">{pendingWakes.length}</span>
        </div>

        <div className="wake-list">
          {pendingWakes.map((wake) => (
            <article className="wake-card" key={wake.id}>
              <div className="wake-card__header">
                <div>
                  <h3>{wake.targetAgentId}</h3>
                  <p>{wake.reason}</p>
                </div>
                <span className="status status-proposed">{wakeLabels[wake.status]}</span>
              </div>
              <div className="wake-card__meta">
                <span className="message-chip">{intentLabels[wake.intent]}</span>
                <span className="message-chip message-chip--mention">来源 {wake.sourceMessageId}</span>
              </div>
              <div className="wake-card__actions">
                <button
                  className="wake-action wake-action--approve"
                  onClick={() => updateWakeStatus(wake.id, "approved")}
                  type="button"
                >
                  <Check aria-hidden="true" size={16} />
                  批准唤醒 {wake.targetAgentId}
                </button>
                <button
                  className="wake-action wake-action--reject"
                  onClick={() => updateWakeStatus(wake.id, "rejected")}
                  type="button"
                >
                  <X aria-hidden="true" size={16} />
                  拒绝唤醒 {wake.targetAgentId}
                </button>
              </div>
            </article>
          ))}

          {pendingWakes.length === 0 ? (
            <div className="wake-empty">
              <GitPullRequestArrow aria-hidden="true" size={18} />
              <p>当前没有待审批的唤醒请求。</p>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
