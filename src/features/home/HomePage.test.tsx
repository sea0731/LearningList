import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderApp } from "@/test/renderApp";

vi.mock("@/lib/appInfo", () => ({
  getAppInfo: vi.fn().mockResolvedValue({ name: "LearningList", version: "0.1.0" }),
}));

vi.mock("@/lib/selfTest", () => ({
  isSelfTestMode: vi.fn().mockResolvedValue(false),
  reportSelfTest: vi.fn(),
}));

describe("HomePage", () => {
  it("shows the app name", () => {
    renderApp("/");
    expect(screen.getByRole("heading", { name: "LearningList" })).toBeInTheDocument();
  });

  it("shows the version from the Rust side", async () => {
    renderApp("/");
    expect(await screen.findByTestId("app-version")).toHaveTextContent("v0.1.0");
  });

  it("shows that the database is ready", async () => {
    renderApp("/");
    expect(await screen.findByTestId("db-status")).toHaveTextContent("0 lessons");
  });
});
