import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoState } from "../src/api";
import { App } from "../src/App";
import { ConversationView } from "../src/views/ConversationView";
import { RunView } from "../src/views/RunView";

describe("App", () => {
  it("renders the three Aster workspace views", () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "总览" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "运行" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "会话" })).toBeTruthy();
    expect(screen.getByText("运行 #demo")).toBeTruthy();
  });

  it("switches between overview and conversation views", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "总览" }));
    expect(screen.getByText("协作席位")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "会话" }));
    expect(screen.getByText("输入消息")).toBeTruthy();
  });

  it("surfaces wake queue summaries in overview and run views", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "总览" }));
    expect(screen.getByText("待处理唤醒")).toBeTruthy();
    expect(screen.getByText("管理待办")).toBeTruthy();
    expect(screen.getByText("1 项")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "运行" }));
    expect(screen.getByText("会话影响")).toBeTruthy();
    expect(screen.getByText("最近唤醒决策")).toBeTruthy();
    expect(screen.getByText("@reviewer")).toBeTruthy();
    expect(screen.queryByText("@worker_b")).toBeNull();
  });

  it("shares wake decisions across conversation, overview, and run views", () => {
    const originalWakeRequests = demoState.wakeRequests.map((wake) => ({ ...wake }));
    demoState.wakeRequests.splice(
      0,
      demoState.wakeRequests.length,
      originalWakeRequests[1],
      originalWakeRequests[0]
    );

    try {
      render(<App />);

      fireEvent.click(screen.getByRole("button", { name: "运行" }));
      expect(screen.getByText("最近唤醒决策")).toBeTruthy();
      expect(screen.getByText("@reviewer")).toBeTruthy();
      expect(screen.queryByText("@worker_b")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "会话" }));
      fireEvent.click(screen.getByRole("button", { name: "批准唤醒 worker_b" }));

      expect(screen.getByText("worker_b 唤醒已批准")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "总览" }));
      const metrics = within(screen.getByLabelText("运行指标"));
      expect(screen.getByText("待处理唤醒")).toBeTruthy();
      expect(metrics.getByText("0")).toBeTruthy();
      expect(screen.getByText("管理待办")).toBeTruthy();
      expect(screen.getByText("0 项")).toBeTruthy();
      expect(screen.queryByText("@worker_b")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "运行" }));
      expect(screen.getByText("最近唤醒决策")).toBeTruthy();
      expect(screen.getByText("@worker_b")).toBeTruthy();
      expect(screen.queryByText("@reviewer")).toBeNull();
    } finally {
      demoState.wakeRequests.splice(0, demoState.wakeRequests.length, ...originalWakeRequests);
    }
  });

  it("shows the last decided wake in run view across rerenders", () => {
    const customState = {
      ...demoState,
      wakeRequests: [
        {
          ...demoState.wakeRequests[0],
          id: "wake_pending",
          targetAgentId: "worker_b",
          status: "pending_management" as const
        },
        {
          ...demoState.wakeRequests[1],
          id: "wake_first_decided",
          targetAgentId: "reviewer",
          status: "approved" as const
        },
        {
          ...demoState.wakeRequests[1],
          id: "wake_last_decided",
          targetAgentId: "planner",
          status: "executed" as const
        }
      ]
    };

    const { rerender } = render(<RunView state={customState} />);

    expect(screen.getByText("最近唤醒决策")).toBeTruthy();
    expect(screen.getByText("@planner")).toBeTruthy();
    expect(screen.queryByText("@reviewer")).toBeNull();

    const nextState = {
      ...customState,
      wakeRequests: [
        ...customState.wakeRequests,
        {
          ...demoState.wakeRequests[1],
          id: "wake_latest_decided",
          targetAgentId: "worker_a",
          status: "rejected" as const
        }
      ]
    };

    rerender(<RunView state={nextState} />);

    expect(screen.getByText("@worker_a")).toBeTruthy();
    expect(screen.queryByText("@planner")).toBeNull();
  });

  it("renders the conversation workspace with channel rail and wake queue", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    expect(screen.getByRole("heading", { name: "管理频道" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "运行公共频道 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "任务 task_worker_a 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "私聊 worker_a" })).toBeTruthy();
    expect(screen.getByText("待管理审批")).toBeTruthy();
    expect(screen.getByRole("button", { name: "批准唤醒 worker_b" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "拒绝唤醒 worker_b" })).toBeTruthy();
  });

  it("switches active conversation threads from the channel rail", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    const composer = screen.getByRole("textbox", { name: "输入消息" });

    expect(screen.getByText("请优先补齐事件日志测试，并保持文件所有权边界。")).toBeTruthy();
    expect(
      screen.queryByText("已收到。我会只修改 apps/server/src/events/，先写失败测试再实现。")
    ).toBeNull();
    expect((composer as HTMLTextAreaElement).value).toBe("继续围绕 任务 task_worker_a 协作，完成后同步测试结果。");

    fireEvent.click(screen.getByRole("button", { name: "运行公共频道 1" }));

    expect(screen.getByText("已收到。我会只修改 apps/server/src/events/，先写失败测试再实现。")).toBeTruthy();
    expect(screen.queryByText("请优先补齐事件日志测试，并保持文件所有权边界。")).toBeNull();
    expect((composer as HTMLTextAreaElement).value).toBe("继续围绕 运行公共频道 协作，完成后同步测试结果。");

    fireEvent.click(screen.getByRole("button", { name: "任务 task_worker_a 2" }));

    expect(screen.getByText("请优先补齐事件日志测试，并保持文件所有权边界。")).toBeTruthy();
    expect((composer as HTMLTextAreaElement).value).toBe("继续围绕 任务 task_worker_a 协作，完成后同步测试结果。");
  });

  it("preserves per-channel drafts when switching threads", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    const composer = screen.getByRole("textbox", { name: "输入消息" });

    fireEvent.change(composer, { target: { value: "自定义任务草稿" } });
    expect((composer as HTMLTextAreaElement).value).toBe("自定义任务草稿");

    fireEvent.click(screen.getByRole("button", { name: "运行公共频道 1" }));

    expect((composer as HTMLTextAreaElement).value).toBe("继续围绕 运行公共频道 协作，完成后同步测试结果。");

    fireEvent.click(screen.getByRole("button", { name: "任务 task_worker_a 2" }));

    expect((composer as HTMLTextAreaElement).value).toBe("自定义任务草稿");
  });

  it("preserves local state across stale rerenders and adopts fresh prop updates", () => {
    const { rerender } = render(<ConversationView state={demoState} />);

    expect(screen.getByText("请优先补齐事件日志测试，并保持文件所有权边界。")).toBeTruthy();
    expect(screen.getByText("worker_b 唤醒待管理审批")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已批准")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "运行公共频道 1" }));
    expect(screen.getByText("已收到。我会只修改 apps/server/src/events/，先写失败测试再实现。")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "批准唤醒 worker_b" }));
    expect(screen.getByText("当前没有待审批的唤醒请求。")).toBeTruthy();

    const nextState = {
      ...demoState,
      channels: demoState.channels.map((channel) => ({ ...channel })),
      wakeRequests: demoState.wakeRequests.map((wake) => ({ ...wake }))
    };

    rerender(<ConversationView state={nextState} />);

    expect(screen.getByText("已收到。我会只修改 apps/server/src/events/，先写失败测试再实现。")).toBeTruthy();
    expect(screen.queryByText("请优先补齐事件日志测试，并保持文件所有权边界。")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "任务 task_worker_a 2" }));
    expect(screen.getByText("worker_b 唤醒已批准")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已批准")).toBeTruthy();

    const freshState = {
      ...nextState,
      channels: nextState.channels.map((channel) => ({
        ...channel,
        active: channel.id === "management:demo"
      })),
      wakeRequests: nextState.wakeRequests.map((wake) => ({
        ...wake,
        status: "executed" as const
      }))
    };

    rerender(<ConversationView state={freshState} />);

    expect(screen.getByText("已收到唤醒申请，等待管理层对 worker_b 的协作请求做出审批。")).toBeTruthy();
    expect(screen.queryByText("请优先补齐事件日志测试，并保持文件所有权边界。")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "任务 task_worker_a 2" }));
    expect(screen.getByText("worker_b 唤醒已执行")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已执行")).toBeTruthy();
    expect(screen.queryByText("worker_b 唤醒已批准")).toBeNull();
    expect(screen.queryByText("reviewer 唤醒已批准")).toBeNull();
  });

  it("approving a wake removes it from the queue and updates the related message badge", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    expect(screen.getByText("worker_b 唤醒待管理审批")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已批准")).toBeTruthy();
    expect(screen.getByText("待管理审批")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "批准唤醒 worker_b" }));

    expect(screen.getByText("worker_b 唤醒已批准")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已批准")).toBeTruthy();
    expect(screen.queryByText("待管理审批")).toBeNull();
    expect(screen.getByText("当前没有待审批的唤醒请求。")).toBeTruthy();
  });

  it("rejecting a wake updates the related message badge", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    fireEvent.click(screen.getByRole("button", { name: "拒绝唤醒 worker_b" }));

    expect(screen.getByText("worker_b 唤醒已拒绝")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已批准")).toBeTruthy();
    expect(screen.queryByText("待管理审批")).toBeNull();
  });

  it("renders one wake chip per wake request for the same message", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    expect(screen.getByText("worker_b 唤醒待管理审批")).toBeTruthy();
    expect(screen.getByText("reviewer 唤醒已批准")).toBeTruthy();
  });
});
