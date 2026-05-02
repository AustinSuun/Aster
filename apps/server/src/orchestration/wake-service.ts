import type {
  AsterEvent,
  ChannelKind,
  MessageIntent,
  MessageSource,
  MessageVisibility,
  WakeIntent,
  WakeRoute,
  WakeStatus
} from "../events/types";

export type WakeServiceOptions = {
  appendEvent: (event: AsterEvent) => Promise<void>;
  now: () => string;
  ids: {
    message: () => string;
    wake: () => string;
  };
};

export type PostMessageInput = {
  runId: string;
  taskId?: string;
  agentId?: string;
  content: string;
  source: MessageSource;
  channelKind?: ChannelKind;
  targetAgentId?: string;
  runningAgentIds?: string[];
  intent: MessageIntent;
  visibility: MessageVisibility;
};

export type WakeDecisionInput = {
  runId: string;
  taskId?: string;
  wakeId: string;
  sourceMessageId: string;
  sourceChannelKind: ChannelKind;
  sourceAgentId?: string;
  targetAgentId: string;
  intent: WakeIntent;
};

export type ApproveWakeInput = WakeDecisionInput & {
  approverAgentId?: string;
};

export type RejectWakeInput = WakeDecisionInput & {
  rejectReason: string;
};

type PostMessageResult = {
  messageId: string;
  wakeIds: string[];
};

const mentionPattern = /@([A-Za-z0-9_-]+)/g;

const parseMentions = (content: string): string[] => {
  const mentions: string[] = [];
  for (const match of content.matchAll(mentionPattern)) {
    const mention = match[1];
    if (mention && !mentions.includes(mention)) {
      mentions.push(mention);
    }
  }
  return mentions;
};

const channelKindForMessage = (input: PostMessageInput): ChannelKind => {
  if (input.channelKind) {
    return input.channelKind;
  }
  if (input.visibility === "management") {
    return "management";
  }
  if (input.taskId) {
    return "task";
  }
  return "run";
};

const threadIdForMessage = (input: PostMessageInput, channelKind: ChannelKind, mentions: string[]): string => {
  const primaryTarget = channelKind === "dm" ? input.targetAgentId ?? mentions[0] : mentions[0] ?? input.targetAgentId;
  if (channelKind === "dm" && primaryTarget) {
    const senderToken = input.agentId ?? input.source;
    const namespace = input.visibility === "management" ? `dm:management:${input.runId}` : `dm:${input.runId}`;
    return `${namespace}:${[senderToken, primaryTarget].sort().join(":")}`;
  }
  if (channelKind === "task" && input.taskId) {
    return `task:${input.taskId}`;
  }
  if (channelKind === "management") {
    return `management:${input.taskId ?? input.runId}`;
  }
  return `run:${input.runId}`;
};

const wakeReason = (route: WakeRoute, status: WakeStatus): string => {
  if (status === "rejected") {
    return "target agent is already running";
  }
  if (route === "auto" && status === "approved") {
    return "dm collaborate auto-approved";
  }
  return "group mention requires management approval";
};

export class WakeService {
  constructor(private readonly options: WakeServiceOptions) {}

  async postMessage(input: PostMessageInput): Promise<PostMessageResult> {
    const messageId = this.options.ids.message();
    const mentions = parseMentions(input.content);
    const channelKind = channelKindForMessage(input);
    const threadId = threadIdForMessage(input, channelKind, mentions);
    const isContextOnlyDmManagementIntent =
      channelKind === "dm" &&
      mentions.length === 0 &&
      input.targetAgentId !== undefined &&
      (input.intent === "structure_change" || input.intent === "task_update_request");

    await this.options.appendEvent({
      ts: this.options.now(),
      type: "message.appended",
      run_id: input.runId,
      ...(input.taskId ? { task_id: input.taskId } : {}),
      ...(input.agentId ? { agent_id: input.agentId } : {}),
      message_id: messageId,
      payload: {
        content: input.content,
        source: input.source,
        channel_kind: channelKind,
        visibility: input.visibility,
        mentions,
        intent: input.intent,
        thread_id: threadId
      }
    });

    if (input.intent === "chat" || (mentions.length === 0 && !isContextOnlyDmManagementIntent)) {
      return { messageId, wakeIds: [] };
    }

    const wakeTargets: string[] = isContextOnlyDmManagementIntent
      ? input.targetAgentId
        ? [input.targetAgentId]
        : []
      : channelKind === "dm"
        ? (input.targetAgentId ?? mentions[0])
          ? [input.targetAgentId ?? mentions[0]]
          : []
        : mentions;
    const wakeIds: string[] = [];
    for (const targetAgentId of wakeTargets) {
      const wakeId = this.options.ids.wake();
      wakeIds.push(wakeId);
      const route = channelKind === "dm" && input.intent === "collaborate" ? "auto" : "management";
      const status = input.runningAgentIds?.includes(targetAgentId)
        ? "rejected"
        : route === "auto"
          ? "approved"
          : "pending_management";

      await this.requestWake({
        input,
        channelKind,
        messageId,
        wakeId,
        targetAgentId,
        route,
        status
      });
    }

    return { messageId, wakeIds };
  }

  async approveWake(input: ApproveWakeInput): Promise<void> {
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "wake.approved",
      run_id: input.runId,
      ...(input.taskId ? { task_id: input.taskId } : {}),
      wake_id: input.wakeId,
      payload: {
        source_message_id: input.sourceMessageId,
        source_channel_kind: input.sourceChannelKind,
        ...(input.sourceAgentId ? { source_agent_id: input.sourceAgentId } : {}),
        target_agent_id: input.targetAgentId,
        intent: input.intent,
        route: "management",
        reason: "management approved wake request",
        ...(input.approverAgentId ? { approver_agent_id: input.approverAgentId } : {})
      }
    });
  }

  async rejectWake(input: RejectWakeInput): Promise<void> {
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "wake.rejected",
      run_id: input.runId,
      ...(input.taskId ? { task_id: input.taskId } : {}),
      wake_id: input.wakeId,
      payload: {
        source_message_id: input.sourceMessageId,
        source_channel_kind: input.sourceChannelKind,
        ...(input.sourceAgentId ? { source_agent_id: input.sourceAgentId } : {}),
        target_agent_id: input.targetAgentId,
        intent: input.intent,
        route: "management",
        reason: "management rejected wake request",
        reject_reason: input.rejectReason
      }
    });
  }

  private async requestWake(args: {
    input: PostMessageInput;
    channelKind: ChannelKind;
    messageId: string;
    wakeId: string;
    targetAgentId: string;
    route: WakeRoute;
    status: WakeStatus;
  }): Promise<void> {
    const payload = {
      source_message_id: args.messageId,
      source_channel_kind: args.channelKind,
      ...(args.input.agentId ? { source_agent_id: args.input.agentId } : {}),
      target_agent_id: args.targetAgentId,
      intent: args.input.intent,
      route: args.route,
      reason: wakeReason(args.route, args.status)
    };

    await this.options.appendEvent({
      ts: this.options.now(),
      type: "wake.requested",
      run_id: args.input.runId,
      ...(args.input.taskId ? { task_id: args.input.taskId } : {}),
      wake_id: args.wakeId,
      payload
    });
    await this.options.appendEvent({
      ts: this.options.now(),
      type: "wake.routed",
      run_id: args.input.runId,
      ...(args.input.taskId ? { task_id: args.input.taskId } : {}),
      wake_id: args.wakeId,
      payload: {
        ...payload,
        status: args.status
      }
    });

    if (args.status === "approved") {
      await this.options.appendEvent({
        ts: this.options.now(),
        type: "wake.approved",
        run_id: args.input.runId,
        ...(args.input.taskId ? { task_id: args.input.taskId } : {}),
        wake_id: args.wakeId,
        payload: {
          ...payload,
          status: args.status
        }
      });
      return;
    }

    if (args.status === "rejected") {
      await this.options.appendEvent({
        ts: this.options.now(),
        type: "wake.rejected",
        run_id: args.input.runId,
        ...(args.input.taskId ? { task_id: args.input.taskId } : {}),
        wake_id: args.wakeId,
        payload: {
          ...payload,
          status: args.status,
          reject_reason: "already_running"
        }
      });
    }
  }
}
