import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { deleteBoardAction } from "@/modules/board/presentation/actions/board-actions";
import { DeleteBoardSection } from "./delete-board-section";

vi.mock("@/modules/board/presentation/actions/board-actions", () => ({
  deleteBoardAction: vi.fn(),
}));

afterEach(() => {
  vi.mocked(deleteBoardAction).mockReset();
});

async function openDialog() {
  render(<DeleteBoardSection boardId="board-1" name="中野のボード" />);
  fireEvent.click(screen.getByRole("button", { name: "掲示板を削除" }));
  return screen.findByRole("button", { name: "削除する" });
}

test("掲示板名を正しく入力するまで、削除のボタンを押せない", async () => {
  const button = await openDialog();
  expect(button).toBeDisabled();

  fireEvent.change(screen.getByLabelText("掲示板名"), {
    target: { value: "中野" },
  });
  expect(button).toBeDisabled();

  fireEvent.change(screen.getByLabelText("掲示板名"), {
    target: { value: "中野のボード" },
  });
  expect(button).toBeEnabled();
});

test("削除できなかったときは、ダイアログに理由を表示する", async () => {
  vi.mocked(deleteBoardAction).mockResolvedValue({
    ok: false,
    error: "掲示物（撤去済みを含む）がある掲示板は削除できません。",
  });
  const button = await openDialog();
  fireEvent.change(screen.getByLabelText("掲示板名"), {
    target: { value: "中野のボード" },
  });

  fireEvent.click(button);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "掲示物（撤去済みを含む）がある掲示板は削除できません。",
  );
  expect(deleteBoardAction).toHaveBeenCalledWith("board-1");
});
