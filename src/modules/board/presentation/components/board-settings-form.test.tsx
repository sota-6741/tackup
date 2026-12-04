import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { updateBoardSettingsAction } from "@/modules/board/presentation/actions/board-actions";
import { BoardSettingsForm } from "./board-settings-form";

vi.mock("@/modules/board/presentation/actions/board-actions", () => ({
  updateBoardSettingsAction: vi.fn(),
}));

afterEach(() => {
  vi.mocked(updateBoardSettingsAction).mockReset();
});

function renderForm() {
  render(
    <BoardSettingsForm
      boardId="board-1"
      name="中野のボード"
      isPublic={false}
    />,
  );
}

test("今の掲示板名と公開設定を入れて開く", () => {
  renderForm();

  expect(screen.getByLabelText(/掲示板名/)).toHaveValue("中野のボード");
  expect(screen.getByRole("radio", { name: /非公開/ })).toBeChecked();
});

test("保存すると、掲示板の ID と入力した値を送り、保存したことを表示する", async () => {
  vi.mocked(updateBoardSettingsAction).mockResolvedValue({
    nameError: null,
    error: null,
    saved: true,
    values: { name: "中野区のボード", isPublic: true },
  });
  renderForm();

  fireEvent.change(screen.getByLabelText(/掲示板名/), {
    target: { value: "中野区のボード" },
  });
  fireEvent.click(screen.getByRole("radio", { name: /^公開/ }));
  fireEvent.click(screen.getByRole("button", { name: "保存する" }));

  expect(await screen.findByRole("status")).toHaveTextContent("保存しました。");
  const [boardId, , formData] = vi.mocked(updateBoardSettingsAction).mock
    .calls[0] as [string, unknown, FormData];
  expect(boardId).toBe("board-1");
  expect(formData.get("name")).toBe("中野区のボード");
  expect(formData.get("visibility")).toBe("public");
});

test("掲示板名の誤りは名前の欄に、そのほかの失敗はボタンの近くに表示する", async () => {
  vi.mocked(updateBoardSettingsAction).mockResolvedValueOnce({
    nameError: "掲示板名を入力してください。",
    error: null,
    saved: false,
    values: { name: "", isPublic: false },
  });
  renderForm();

  fireEvent.click(screen.getByRole("button", { name: "保存する" }));

  await waitFor(() =>
    expect(screen.getByLabelText(/掲示板名/)).toHaveAttribute(
      "aria-invalid",
      "true",
    ),
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "掲示板名を入力してください。",
  );
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("保存したあとに書き換えたら、「保存しました。」を消す", async () => {
  vi.mocked(updateBoardSettingsAction).mockResolvedValue({
    nameError: null,
    error: null,
    saved: true,
    values: { name: "中野のボード", isPublic: false },
  });
  renderForm();
  fireEvent.click(screen.getByRole("button", { name: "保存する" }));
  await screen.findByRole("status");

  fireEvent.change(screen.getByLabelText(/掲示板名/), {
    target: { value: "中野区のボード" },
  });

  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
