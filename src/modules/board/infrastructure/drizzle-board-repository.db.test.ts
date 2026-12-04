import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { user } from "@/modules/auth/infrastructure/schema";
import { post } from "@/modules/post/infrastructure/schema";
import { DatabaseError } from "@/shared/infrastructure/database-error";
import { testDb } from "@/shared/testing/test-db";
import { makeDrizzleBoardRepository } from "./drizzle-board-repository";
import { boardMember, inviteToken } from "./schema";

const repository = makeDrizzleBoardRepository(testDb);

async function insertUser(id: string) {
  const now = new Date();
  await testDb.insert(user).values({
    id,
    name: id,
    email: `${id}@example.com`,
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
}

test("掲示板を作成すると、DB が振った ID と日時を含めて返す", async () => {
  const board = await repository.create({
    name: "中野のボード",
    isPublic: true,
  });

  expect(board).toMatchObject({ name: "中野のボード", isPublic: true });
  expect(board.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(board.createdAt).toBeInstanceOf(Date);
  expect(await repository.findById(board.id)).toEqual(board);
});

test("存在しない掲示板の ID で探すと null を返す", async () => {
  const found = await repository.findById(
    "00000000-0000-0000-0000-000000000000",
  );

  expect(found).toBeNull();
});

test("UUID 形式でない ID で探すと、エラーにならず null を返す", async () => {
  expect(await repository.findById("missing-board")).toBeNull();
  expect(await repository.findMember("missing-board", "user-1")).toBeNull();
});

test("メンバーを追加すると、ロール付きで取得できる", async () => {
  await insertUser("user-1");
  const board = await repository.create({ name: "A", isPublic: false });

  await repository.addMember({
    boardId: board.id,
    userId: "user-1",
    role: "poster",
  });

  expect(await repository.findMember(board.id, "user-1")).toMatchObject({
    boardId: board.id,
    userId: "user-1",
    role: "poster",
  });
});

test("所属していないユーザーのメンバー情報は null を返す", async () => {
  const board = await repository.create({ name: "A", isPublic: false });

  expect(await repository.findMember(board.id, "user-1")).toBeNull();
});

test("同じユーザーを同じ掲示板に2回追加するとエラーになる", async () => {
  await insertUser("user-1");
  const board = await repository.create({ name: "A", isPublic: false });
  const member = {
    boardId: board.id,
    userId: "user-1",
    role: "admin",
  } as const;
  await repository.addMember(member);

  await expect(repository.addMember(member)).rejects.toThrow();
});

test("DB のエラーは、SQL の値を含まない DatabaseError になる", async () => {
  const member = {
    boardId: "00000000-0000-4000-8000-000000000000",
    userId: "secret-user-id",
    role: "admin",
  } as const;

  const error = await repository.addMember(member).catch((error) => error);

  expect(error).toBeInstanceOf(DatabaseError);
  expect(error.code).toBe("23503");
  expect(error.message).not.toContain("secret-user-id");
});

test("所属する掲示板を、所属した日時の新しい順に返す", async () => {
  await insertUser("user-1");
  const boardA = await repository.create({ name: "A", isPublic: false });
  const boardB = await repository.create({ name: "B", isPublic: false });
  await testDb.insert(boardMember).values([
    {
      boardId: boardA.id,
      userId: "user-1",
      role: "poster",
      createdAt: new Date("2026-02-01T00:00:00Z"),
    },
    {
      boardId: boardB.id,
      userId: "user-1",
      role: "admin",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
  ]);

  const boards = await repository.findAllByUserId("user-1");

  expect(boards.map((board) => board.name)).toEqual(["A", "B"]);
});

test("所属する掲示板がなければ空の配列を返す", async () => {
  expect(await repository.findAllByUserId("user-1")).toEqual([]);
});

test("招待リンクを追加すると、有効な状態で保存される", async () => {
  const board = await repository.create({ name: "A", isPublic: false });

  await repository.addInviteToken({ boardId: board.id, token: "token-1" });

  const tokens = await testDb.select().from(inviteToken);
  expect(tokens).toHaveLength(1);
  expect(tokens[0]).toMatchObject({
    boardId: board.id,
    token: "token-1",
    revokedAt: null,
  });
});

test("同じ掲示板に有効な招待リンクを2つ追加するとエラーになる", async () => {
  const board = await repository.create({ name: "A", isPublic: false });
  await repository.addInviteToken({ boardId: board.id, token: "token-1" });

  await expect(
    repository.addInviteToken({ boardId: board.id, token: "token-2" }),
  ).rejects.toThrow();
});

test("失効していない招待リンクだけを返す", async () => {
  const board = await repository.create({ name: "A", isPublic: true });
  await testDb.insert(inviteToken).values([
    { boardId: board.id, token: "token-old", revokedAt: new Date() },
    { boardId: board.id, token: "token-new" },
  ]);

  expect(await repository.findActiveInviteToken(board.id)).toMatchObject({
    boardId: board.id,
    token: "token-new",
    revokedAt: null,
  });
});

test("有効な招待リンクがなければ null を返す", async () => {
  const board = await repository.create({ name: "A", isPublic: true });
  await testDb
    .insert(inviteToken)
    .values({ boardId: board.id, token: "token-old", revokedAt: new Date() });

  expect(await repository.findActiveInviteToken(board.id)).toBeNull();
  expect(await repository.findActiveInviteToken("missing-board")).toBeNull();
});

test("掲示板の有効な招待リンクを失効させ、他の掲示板の招待リンクは変えない", async () => {
  const board = await repository.create({ name: "A", isPublic: true });
  const otherBoard = await repository.create({ name: "B", isPublic: true });
  await repository.addInviteToken({ boardId: board.id, token: "token-a" });
  await repository.addInviteToken({ boardId: otherBoard.id, token: "token-b" });

  await repository.revokeActiveInviteToken(board.id);

  const [revoked] = await testDb
    .select()
    .from(inviteToken)
    .where(eq(inviteToken.token, "token-a"));
  expect(revoked.revokedAt).toBeInstanceOf(Date);
  expect(await repository.findActiveInviteToken(board.id)).toBeNull();
  expect(await repository.findActiveInviteToken(otherBoard.id)).toMatchObject({
    token: "token-b",
  });
});

test("すでに失効している招待リンクの失効日時は上書きしない", async () => {
  const board = await repository.create({ name: "A", isPublic: true });
  const revokedAt = new Date("2026-01-01T00:00:00Z");
  await testDb
    .insert(inviteToken)
    .values({ boardId: board.id, token: "token-old", revokedAt });
  await repository.addInviteToken({ boardId: board.id, token: "token-new" });

  await repository.revokeActiveInviteToken(board.id);

  const [old] = await testDb
    .select()
    .from(inviteToken)
    .where(eq(inviteToken.token, "token-old"));
  expect(old.revokedAt).toEqual(revokedAt);
});

test("有効な招待リンクがなくても、失効はエラーにならない", async () => {
  const board = await repository.create({ name: "A", isPublic: true });

  await expect(
    repository.revokeActiveInviteToken(board.id),
  ).resolves.toBeUndefined();
  await expect(
    repository.revokeActiveInviteToken("missing-board"),
  ).resolves.toBeUndefined();
});

test("失効させたあとは、同じ掲示板に新しい招待リンクを追加できる", async () => {
  const board = await repository.create({ name: "A", isPublic: true });
  await repository.addInviteToken({ boardId: board.id, token: "token-old" });

  await repository.revokeActiveInviteToken(board.id);
  await repository.addInviteToken({ boardId: board.id, token: "token-new" });

  expect(await repository.findActiveInviteToken(board.id)).toMatchObject({
    token: "token-new",
  });
});

test("掲示板の行をロックして返す。ない掲示板と UUID 形式でない ID は null を返す", async () => {
  const board = await repository.create({ name: "A", isPublic: false });

  expect(await repository.lockById(board.id)).toEqual(board);
  expect(
    await repository.lockById("00000000-0000-0000-0000-000000000000"),
  ).toBeNull();
  expect(await repository.lockById("missing-board")).toBeNull();
});

test("有効な招待リンクのトークンから掲示板を探せる。失効したトークンと、存在しないトークンは null を返す", async () => {
  const created = await repository.create({ name: "A", isPublic: true });
  const other = await repository.create({ name: "B", isPublic: true });
  await repository.addInviteToken({ boardId: created.id, token: "token-old" });
  await repository.addInviteToken({ boardId: other.id, token: "token-other" });
  await repository.revokeActiveInviteToken(created.id);
  await repository.addInviteToken({ boardId: created.id, token: "token-new" });

  expect(await repository.findByActiveInviteToken("token-new")).toEqual(
    created,
  );
  expect(await repository.findByActiveInviteToken("token-other")).toEqual(
    other,
  );
  expect(await repository.findByActiveInviteToken("token-old")).toBeNull();
  expect(await repository.findByActiveInviteToken("token-unknown")).toBeNull();
});

test.each([
  ["NUL 文字を含むトークン", "token\u0000"],
  ["空のトークン", ""],
  ["長すぎるトークン", "a".repeat(101)],
])("%s で探しても、エラーにならず null を返す", async (_, token) => {
  expect(await repository.findByActiveInviteToken(token)).toBeNull();
});

test("掲示板名と公開設定を書き換えると、書き換えたあとの掲示板を返す", async () => {
  const created = await repository.create({
    name: "中野のボード",
    isPublic: false,
  });

  const updated = await repository.update({
    id: created.id,
    name: "中野区のボード",
    isPublic: true,
  });

  expect(updated).toMatchObject({
    id: created.id,
    name: "中野区のボード",
    isPublic: true,
  });
  expect(await repository.findById(created.id)).toEqual(updated);
});

test("ない掲示板や、UUID でない ID を書き換えようとすると null を返す", async () => {
  expect(
    await repository.update({
      id: "00000000-0000-4000-8000-000000000000",
      name: "x",
      isPublic: true,
    }),
  ).toBeNull();
  expect(
    await repository.update({ id: "not-a-uuid", name: "x", isPublic: true }),
  ).toBeNull();
});

function postRow(boardId: string) {
  const id = randomUUID();
  return {
    id,
    publicId: id,
    boardId,
    title: "夏祭りのお知らせ",
    originalKey: `boards/${boardId}/posts/${id}/original`,
    originalContentType: "application/pdf" as const,
    originalSize: 1,
    thumbnailKey: `boards/${boardId}/posts/${id}/thumbnail`,
    thumbnailSize: 1,
    thumbnailWidth: 800,
    thumbnailHeight: 800,
    publishFrom: new Date("2026-10-01T00:00:00Z"),
    expiresAt: null,
    status: "removed" as const,
  };
}

test("掲示板を消すと、メンバーと招待リンクも消える", async () => {
  await insertUser("user-1");
  const created = await repository.create({
    name: "中野のボード",
    isPublic: true,
  });
  await repository.addMember({
    boardId: created.id,
    userId: "user-1",
    role: "admin",
  });
  await repository.addInviteToken({
    boardId: created.id,
    token: "token-delete",
  });

  await repository.delete(created.id);

  expect(await repository.findById(created.id)).toBeNull();
  expect(await repository.findMember(created.id, "user-1")).toBeNull();
  expect(
    await testDb
      .select()
      .from(inviteToken)
      .where(eq(inviteToken.boardId, created.id)),
  ).toEqual([]);
});

test("撤去済みの掲示物も、掲示物があるものとして数える", async () => {
  const created = await repository.create({
    name: "中野のボード",
    isPublic: true,
  });
  expect(await repository.hasPosts(created.id)).toBe(false);

  await testDb.insert(post).values(postRow(created.id));

  expect(await repository.hasPosts(created.id)).toBe(true);
});

test("掲示物のある掲示板を消そうとすると、DB が止める", async () => {
  const created = await repository.create({
    name: "中野のボード",
    isPublic: true,
  });
  await testDb.insert(post).values(postRow(created.id));

  await expect(repository.delete(created.id)).rejects.toThrow(DatabaseError);
  expect(await repository.findById(created.id)).not.toBeNull();
});
