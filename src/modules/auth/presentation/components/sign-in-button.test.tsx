import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { signIn } from "@/modules/auth/presentation/lib/auth-client";
import { SignInButton } from "./sign-in-button";

vi.mock("@/modules/auth/presentation/lib/auth-client", () => ({
  signIn: { social: vi.fn() },
}));

test("Google でサインインし、ログイン後は渡された戻り先へ移動する", () => {
  render(<SignInButton returnPath="/posts/abc" />);

  const button = screen.getByRole("button", { name: "Google でサインイン" });
  expect(button).toBeInTheDocument();

  fireEvent.click(button);
  expect(signIn.social).toHaveBeenCalledWith({
    provider: "google",
    callbackURL: "/posts/abc",
  });
});
