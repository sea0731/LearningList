import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { routes } from "@/app/routes";

vi.mock("@/lib/appInfo", () => ({
  getAppInfo: vi.fn().mockResolvedValue({ name: "LearningList", version: "0.1.0" }),
}));

vi.mock("@/lib/selfTest", () => ({
  isSelfTestMode: vi.fn().mockResolvedValue(false),
  reportSelfTest: vi.fn(),
}));

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}

describe("HomePage", () => {
  it("shows the app name", () => {
    renderAt("/");
    expect(screen.getByRole("heading", { name: "LearningList" })).toBeInTheDocument();
  });

  it("shows the version from the Rust side", async () => {
    renderAt("/");
    expect(await screen.findByTestId("app-version")).toHaveTextContent("v0.1.0");
  });
});
