import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";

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

  it("renders the conversation workspace with channel rail and wake queue", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "会话" }));

    expect(screen.getByRole("button", { name: "运行公共频道 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "任务 task_worker_a 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "私聊 worker_a" })).toBeTruthy();
    expect(screen.getByText("待管理审批")).toBeTruthy();
    expect(screen.getByRole("button", { name: "批准唤醒 worker_b" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "拒绝唤醒 worker_b" })).toBeTruthy();
  });
});
