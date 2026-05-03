import { describe, expect, it } from "vitest";
import type { AsterEvent } from "../src/events/types";
import { WakeService } from "../src/orchestration/wake-service";

const createService = () => {
  const events: AsterEvent[] = [];
  const service = new WakeService({
    appendEvent: async (event) => {
      events.push(event);
    },
    now: () => `2026-04-27T00:00:0${events.length}.000Z`,
    ids: {
      message: () => `msg_${events.filter((event) => event.type === "message.appended").length + 1}`,
      wake: () => `wake_${events.filter((event) => event.type === "wake.requested").length + 1}`
    }
  });

  return { events, service };
};

describe("WakeService", () => {
  it("posts a run message without wake requests when no agent is mentioned", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      content: "please keep the summary updated",
      source: "user",
      intent: "chat",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        message_id: "msg_1",
        payload: {
          content: "please keep the summary updated",
          source: "user",
          channel_kind: "run",
          visibility: "public",
          mentions: [],
          intent: "chat",
          thread_id: "run:run_1"
        }
      }
    ]);
  });

  it("posts a chat message with mentions without wake requests", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      content: "@worker_a please keep the summary updated",
      source: "user",
      intent: "chat",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        message_id: "msg_1",
        payload: {
          content: "@worker_a please keep the summary updated",
          source: "user",
          channel_kind: "run",
          visibility: "public",
          mentions: ["worker_a"],
          intent: "chat",
          thread_id: "run:run_1"
        }
      }
    ]);
  });

  it("auto-approves a collaborate DM with an explicit target mention", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a please review the failing test",
      source: "agent",
      channelKind: "dm",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.approved"
    ]);
    expect(events[0]).toMatchObject({
      type: "message.appended",
      message_id: "msg_1",
      agent_id: "planner",
      payload: {
        channel_kind: "dm",
        mentions: ["worker_a"],
        thread_id: "dm:run_1:planner:worker_a"
      }
    });
    expect(events[2]).toMatchObject({
      type: "wake.routed",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        route: "auto",
        status: "approved"
      }
    });
  });

  it("uses the message source as the DM sender token when agentId is absent", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      content: "@worker_a please review the failing test",
      source: "user",
      channelKind: "dm",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.approved"
    ]);
    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        channel_kind: "dm",
        mentions: ["worker_a"],
        thread_id: "dm:run_1:user:worker_a"
      }
    });
    expect(events[2]).toMatchObject({
      type: "wake.routed",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        route: "auto",
        status: "approved"
      }
    });
  });

  it("keeps DM context-only replies in the DM thread without creating wake requests", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "following up without a fresh mention",
      source: "agent",
      channelKind: "dm",
      targetAgentId: "worker_a",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: [] });
    expect(events).toEqual([
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "message.appended",
        run_id: "run_1",
        agent_id: "planner",
        message_id: "msg_1",
        payload: {
          content: "following up without a fresh mention",
          source: "agent",
          channel_kind: "dm",
          visibility: "public",
          mentions: [],
          intent: "collaborate",
          thread_id: "dm:run_1:planner:worker_a"
        }
      }
    ]);
  });

  it("routes DM context-only structure changes to pending management for the target agent", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "please reorganize the task breakdown",
      source: "agent",
      channelKind: "dm",
      targetAgentId: "worker_a",
      intent: "structure_change",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed"
    ]);
    expect(events[0]).toMatchObject({
      type: "message.appended",
      message_id: "msg_1",
      agent_id: "planner",
      payload: {
        channel_kind: "dm",
        mentions: [],
        intent: "structure_change",
        thread_id: "dm:run_1:planner:worker_a"
      }
    });
    expect(events[1]).toMatchObject({
      type: "wake.requested",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        intent: "structure_change",
        route: "management"
      }
    });
    expect(events[2]).toMatchObject({
      type: "wake.routed",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        intent: "structure_change",
        route: "management",
        status: "pending_management"
      }
    });
  });

  it("rejects explicit mentions to already-running targets instead of creating active wakes", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a please review the failing test",
      source: "agent",
      channelKind: "dm",
      intent: "collaborate",
      visibility: "public",
      runningAgentIds: ["worker_a"]
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.rejected"
    ]);
    expect(events[1]).toMatchObject({
      type: "wake.requested",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        reason: "target agent is already running"
      }
    });
    expect(events[2]).toMatchObject({
      type: "wake.routed",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        route: "auto",
        status: "rejected",
        reason: "target agent is already running"
      }
    });
    expect(events[3]).toMatchObject({
      type: "wake.rejected",
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        reject_reason: "already_running",
        reason: "target agent is already running"
      }
    });
  });

  it("uses unique mentions in first-seen order for wake routing", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      taskId: "task_1",
      agentId: "planner",
      content: "@worker_b @worker_a @worker_b please coordinate",
      source: "agent",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1", "wake_2"] });
    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        mentions: ["worker_b", "worker_a"]
      }
    });
    expect(events[2]).toMatchObject({
      wake_id: "wake_1",
      payload: { target_agent_id: "worker_b" }
    });
    expect(events[4]).toMatchObject({
      wake_id: "wake_2",
      payload: { target_agent_id: "worker_a" }
    });
  });

  it("routes task group mentions to pending management", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      taskId: "task_1",
      agentId: "planner",
      content: "@worker_a and @reviewer check ownership boundaries",
      source: "agent",
      intent: "collaborate",
      visibility: "public"
    });

    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.requested",
      "wake.routed"
    ]);
    expect(events[2]).toMatchObject({
      wake_id: "wake_1",
      payload: { target_agent_id: "worker_a", route: "management", status: "pending_management" }
    });
    expect(events[4]).toMatchObject({
      wake_id: "wake_2",
      payload: { target_agent_id: "reviewer", route: "management", status: "pending_management" }
    });
  });

  it("routes run-level group mentions on the run thread to pending management", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a and @reviewer check run-level coordination",
      source: "agent",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1", "wake_2"] });
    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        channel_kind: "run",
        thread_id: "run:run_1",
        mentions: ["worker_a", "reviewer"]
      }
    });
    expect(events[2]).toMatchObject({
      wake_id: "wake_1",
      payload: { target_agent_id: "worker_a", route: "management", status: "pending_management" }
    });
    expect(events[4]).toMatchObject({
      wake_id: "wake_2",
      payload: { target_agent_id: "reviewer", route: "management", status: "pending_management" }
    });
  });

  it("uses management task thread ids for task-scoped management messages", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      taskId: "task_1",
      agentId: "planner",
      content: "@manager confirm task ownership",
      source: "agent",
      channelKind: "management",
      intent: "task_update_request",
      visibility: "management"
    });

    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        channel_kind: "management",
        thread_id: "management:task_1"
      }
    });
  });

  it("uses management run thread ids for run-scoped management messages", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@manager confirm run ownership",
      source: "agent",
      channelKind: "management",
      intent: "task_update_request",
      visibility: "management"
    });

    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        channel_kind: "management",
        thread_id: "management:run_1"
      }
    });
  });

  it("routes structural change messages to management", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      agentId: "worker_a",
      content: "@planner split workspace lifetime from artifact lifetime",
      source: "agent",
      channelKind: "dm",
      intent: "structure_change",
      visibility: "management"
    });

    expect(events[2]).toMatchObject({
      type: "wake.routed",
      payload: {
        target_agent_id: "planner",
        route: "management",
        status: "pending_management"
      }
    });
  });

  it("uses a distinct DM thread namespace for management-visible messages", async () => {
    const { events, service } = createService();

    await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a please review the public update",
      source: "agent",
      channelKind: "dm",
      intent: "collaborate",
      visibility: "public"
    });

    await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a please review the management update",
      source: "agent",
      channelKind: "dm",
      intent: "structure_change",
      visibility: "management"
    });

    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        channel_kind: "dm",
        thread_id: "dm:run_1:planner:worker_a"
      }
    });
    expect(events[4]).toMatchObject({
      type: "message.appended",
      payload: {
        channel_kind: "dm",
        thread_id: "dm:management:run_1:planner:worker_a"
      }
    });
  });

  it("routes DM wake requests only to the primary mentioned target", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@worker_a @reviewer please review the failing test",
      source: "agent",
      channelKind: "dm",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events.map((event) => event.type)).toEqual([
      "message.appended",
      "wake.requested",
      "wake.routed",
      "wake.approved"
    ]);
    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        mentions: ["worker_a", "reviewer"],
        thread_id: "dm:run_1:planner:worker_a"
      }
    });
    expect(events[2]).toMatchObject({
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        route: "auto",
        status: "approved"
      }
    });
  });

  it("uses the explicit DM target for both thread identity and wake routing when another agent is mentioned first", async () => {
    const { events, service } = createService();

    const result = await service.postMessage({
      runId: "run_1",
      agentId: "planner",
      content: "@reviewer please pull in @worker_a after you look",
      source: "agent",
      channelKind: "dm",
      targetAgentId: "worker_a",
      intent: "collaborate",
      visibility: "public"
    });

    expect(result).toEqual({ messageId: "msg_1", wakeIds: ["wake_1"] });
    expect(events[0]).toMatchObject({
      type: "message.appended",
      payload: {
        mentions: ["reviewer", "worker_a"],
        thread_id: "dm:run_1:planner:worker_a"
      }
    });
    expect(events[2]).toMatchObject({
      wake_id: "wake_1",
      payload: {
        target_agent_id: "worker_a",
        route: "auto",
        status: "approved"
      }
    });
  });

  it("approves and rejects pending wake requests with explicit events", async () => {
    const { events, service } = createService();

    await service.approveWake({
      runId: "run_1",
      wakeId: "wake_1",
      sourceMessageId: "msg_1",
      sourceChannelKind: "task",
      targetAgentId: "worker_a",
      intent: "collaborate",
      approverAgentId: "manager"
    });
    await service.rejectWake({
      runId: "run_1",
      wakeId: "wake_2",
      sourceMessageId: "msg_2",
      sourceChannelKind: "task",
      targetAgentId: "worker_b",
      intent: "task_update_request",
      rejectReason: "needs clearer file ownership"
    });

    expect(events).toEqual([
      {
        ts: "2026-04-27T00:00:00.000Z",
        type: "wake.approved",
        run_id: "run_1",
        wake_id: "wake_1",
        payload: {
          source_message_id: "msg_1",
          source_channel_kind: "task",
          target_agent_id: "worker_a",
          intent: "collaborate",
          route: "management",
          reason: "management approved wake request",
          approver_agent_id: "manager"
        }
      },
      {
        ts: "2026-04-27T00:00:01.000Z",
        type: "wake.rejected",
        run_id: "run_1",
        wake_id: "wake_2",
        payload: {
          source_message_id: "msg_2",
          source_channel_kind: "task",
          target_agent_id: "worker_b",
          intent: "task_update_request",
          route: "management",
          reason: "management rejected wake request",
          reject_reason: "needs clearer file ownership"
        }
      }
    ]);
  });
});
