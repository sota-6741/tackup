import { expect, test } from "vitest";
import type { Role } from "@/modules/board/domain/board-member";
import { makeInMemoryBoardRepository } from "@/modules/board/testing/in-memory-board-repository";
import { makeInMemoryUnitOfWork } from "@/shared/testing/in-memory-unit-of-work";
import { makeDeleteBoard } from "./delete-board";

async function setup({ role = "admin" }: { role?: Role } = {}) {
  const { repository, boards, members, inviteTokens, postBoardIds } =
    makeInMemoryBoardRepository();
  const deleteBoard = makeDeleteBoard({
    unitOfWork: makeInMemoryUnitOfWork({ boardRepository: repository }),
  });
  const board = await repository.create({
    name: "中野のボード",
    isPublic: true,
  });
  members.push({
    boardId: board.id,
    userId: "user-1",
    role,
    createdAt: new Date(),
  });
  await repository.addInviteToken({ boardId: board.id, token: "token-1" });
  const input = { boardId: board.id, userId: "user-1" };
  return { deleteBoard, boards, members, inviteTokens, postBoardIds, input };
}

test("admin は掲示物のない掲示板を消せ、メンバーと招待リンクも消える", async () => {
  const { deleteBoard, boards, members, inviteTokens, input } = await setup();

  expect(await deleteBoard(input)).toEqual({ ok: true });
  expect(boards).toEqual([]);
  expect(members).toEqual([]);
  expect(inviteTokens).toEqual([]);
});

test("掲示物（撤去済みを含む）がある掲示板は board_has_posts になり、消さない", async () => {
  const { deleteBoard, boards, postBoardIds, input } = await setup();
  postBoardIds.add(input.boardId);

  expect(await deleteBoard(input)).toEqual({
    ok: false,
    reason: "board_has_posts",
  });
  expect(boards).toHaveLength(1);
});

test("poster は forbidden になり、消さない", async () => {
  const { deleteBoard, boards, input } = await setup({ role: "poster" });

  expect(await deleteBoard(input)).toEqual({ ok: false, reason: "forbidden" });
  expect(boards).toHaveLength(1);
});

test.each([
  ["所属していないユーザー", { userId: "user-2" }],
  ["ない掲示板", { boardId: "board-9" }],
])("%s は board_not_found になる", async (_, overrides) => {
  const { deleteBoard, boards, input } = await setup();

  expect(await deleteBoard({ ...input, ...overrides })).toEqual({
    ok: false,
    reason: "board_not_found",
  });
  expect(boards).toHaveLength(1);
});
