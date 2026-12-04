import { expect, test } from "vitest";
import type { Role } from "@/modules/board/domain/board-member";
import { makeInMemoryBoardRepository } from "@/modules/board/testing/in-memory-board-repository";
import { makeInMemoryUnitOfWork } from "@/shared/testing/in-memory-unit-of-work";
import { makeUpdateBoardSettings } from "./update-board-settings";

async function setup({ role = "admin" }: { role?: Role } = {}) {
  const { repository, members, boards } = makeInMemoryBoardRepository();
  const updateBoardSettings = makeUpdateBoardSettings({
    unitOfWork: makeInMemoryUnitOfWork({ boardRepository: repository }),
  });
  const board = await repository.create({
    name: "中野のボード",
    isPublic: false,
  });
  members.push({
    boardId: board.id,
    userId: "user-1",
    role,
    createdAt: new Date(),
  });
  const input = {
    boardId: board.id,
    userId: "user-1",
    name: " 中野区のボード ",
    isPublic: true,
  };
  return { updateBoardSettings, boards, board, input };
}

test("admin は掲示板名と公開設定を書き換えられる。名前の前後の空白は除く", async () => {
  const { updateBoardSettings, boards, input } = await setup();

  const result = await updateBoardSettings(input);

  expect(result).toEqual({ ok: true, board: boards[0] });
  expect(boards[0]).toMatchObject({ name: "中野区のボード", isPublic: true });
});

test("poster は forbidden になり、書き換えない", async () => {
  const { updateBoardSettings, boards, input } = await setup({
    role: "poster",
  });

  const result = await updateBoardSettings(input);

  expect(result).toEqual({ ok: false, reason: "forbidden" });
  expect(boards[0]).toMatchObject({ name: "中野のボード", isPublic: false });
});

test.each([
  ["所属していないユーザー", { userId: "user-2" }],
  ["ない掲示板", { boardId: "board-9" }],
])("%s は board_not_found になる", async (_, overrides) => {
  const { updateBoardSettings, input } = await setup();

  expect(await updateBoardSettings({ ...input, ...overrides })).toEqual({
    ok: false,
    reason: "board_not_found",
  });
});

test.each([
  ["空の名前", " ", "name_empty"],
  ["長すぎる名前", "あ".repeat(51), "name_too_long"],
])("%s はその理由を返し、書き換えない", async (_, name, reason) => {
  const { updateBoardSettings, boards, input } = await setup();

  expect(await updateBoardSettings({ ...input, name })).toEqual({
    ok: false,
    reason,
  });
  expect(boards[0].name).toBe("中野のボード");
});

test("メンバーでない人には、掲示板の行のロックを取らせない", async () => {
  const { repository, boards } = makeInMemoryBoardRepository();
  const board = await repository.create({
    name: "中野のボード",
    isPublic: false,
  });
  let locked = 0;
  const updateBoardSettings = makeUpdateBoardSettings({
    unitOfWork: makeInMemoryUnitOfWork({
      boardRepository: {
        ...repository,
        lockById: async (boardId) => {
          locked += 1;
          return repository.lockById(boardId);
        },
      },
    }),
  });

  const result = await updateBoardSettings({
    boardId: board.id,
    userId: "stranger",
    name: "書き換え",
    isPublic: true,
  });

  expect(result).toEqual({ ok: false, reason: "board_not_found" });
  expect(locked).toBe(0);
  expect(boards[0].name).toBe("中野のボード");
});

test("ロックした掲示板を書き換えられなかったら、起きないはずのことなので例外にする", async () => {
  const { repository, members } = makeInMemoryBoardRepository();
  const board = await repository.create({
    name: "中野のボード",
    isPublic: false,
  });
  members.push({
    boardId: board.id,
    userId: "user-1",
    role: "admin",
    createdAt: new Date(),
  });
  const updateBoardSettings = makeUpdateBoardSettings({
    unitOfWork: makeInMemoryUnitOfWork({
      boardRepository: { ...repository, update: async () => null },
    }),
  });

  await expect(
    updateBoardSettings({
      boardId: board.id,
      userId: "user-1",
      name: "中野区のボード",
      isPublic: true,
    }),
  ).rejects.toThrow();
});
