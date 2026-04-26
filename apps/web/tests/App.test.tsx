import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";

describe("App", () => {
  it("renders the three Aster workspace views", () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "总览" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "运行" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "会话" })).toBeInTheDocument();
    expect(screen.getByText("运行 #demo")).toBeInTheDocument();
  });

  it("switches between overview and conversation views", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "总览" }));
    expect(screen.getByText("协作席位")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "会话" }));
    expect(screen.getByText("输入消息")).toBeInTheDocument();
  });
});
