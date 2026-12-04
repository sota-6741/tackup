import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, expect, test } from "vitest";
import { user } from "@/modules/auth/infrastructure/schema";
import { makeReissueInviteToken } from "@/modules/board/application/reissue-invite-token";
import { makeUpdateBoardSettings } from "@/modules/board/application/update-board-settings";
import { makeDrizzleUnitOfWork } from "@/shared/infrastructure/drizzle-unit-of-work";
import { TEST_DATABASE_URL, testDb } from "@/shared/testing/test-db";
import { makeDrizzleBoardRepository } from "./drizzle-board-repository";
import { board, boardMember, inviteToken } from "./schema";

// testDb は接続が 1 本で、同時に呼んでも順番に実行される。掲示板の行のロックが効くことを確かめるには、
// 別々の接続で 2 つのトランザクションを同時に走らせる必要がある。
const client = postgres(TEST_DATABASE_URL, { max: 4, onnotice: () => {} });
const db = drizzle(client);

afterAll(() => client.end());

/** ロックを待っているあいだに、先のトランザクションを閉じないよう、少し待つ。 */
const WAIT_FOR_LOCK_MS = 200;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const unitOfWork = makeDrizzleUnitOfWork(db, (executor) => ({
  boardRepository: makeDrizzleBoardRepository(executor),
}));

async function setup() {
  const now = new Date();
  await testDb.insert(user).values({
    id: "admin-1",
    name: "admin-1",
    email: "admin-1@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  const repository = makeDrizzleBoardRepository(testDb);
  const created = await repository.create({
    name: "中野のボード",
    isPublic: true,
  });
  await repository.addMember({
    boardId: created.id,
    userId: "admin-1",
    role: "admin",
  });
  await repository.addInviteToken({ boardId: created.id, token: "token-old" });
  return { boardId: created.id };
}

/**
 * 掲示板の行をロックして `change` を行い、ロックを持ったまま `operation` を始める。
 * `operation` はロックが外れるまで待たされ、`change` のあとの状態で確かめるはず。
 */
async function whileLocked<T>({
  boardId,
  change,
  operation,
}: {
  boardId: string;
  change: (tx: Transaction) => Promise<void>;
  operation: () => Promise<T>;
}): Promise<T> {
  let pending: Promise<T> | undefined;
  await db.transaction(async (tx) => {
    await makeDrizzleBoardRepository(tx).lockById(boardId);
    await change(tx);
    pending = operation();
    await sleep(WAIT_FOR_LOCK_MS);
  });
  if (!pending) throw new Error("operation が始まっていない");
  return pending;
}

const reissueInviteToken = makeReissueInviteToken({
  unitOfWork,
  generateInviteToken: () => "token-new",
  appBaseUrl: "https://tackup.example.com",
});

const updateBoardSettings = makeUpdateBoardSettings({ unitOfWork });

function demote(boardId: string) {
  return async (tx: Transaction) => {
    await tx
      .update(boardMember)
      .set({ role: "poster" })
      .where(
        and(
          eq(boardMember.boardId, boardId),
          eq(boardMember.userId, "admin-1"),
        ),
      );
  };
}

async function activeToken(boardId: string) {
  const [active] = await testDb
    .select({ token: inviteToken.token })
    .from(inviteToken)
    .where(
      and(eq(inviteToken.boardId, boardId), isNull(inviteToken.revokedAt)),
    );
  return active?.token;
}

test("降格と同時に再発行しても、降格のあとのロールで確かめ、再発行しない", async () => {
  const { boardId } = await setup();

  const result = await whileLocked({
    boardId,
    change: demote(boardId),
    operation: () => reissueInviteToken({ boardId, userId: "admin-1" }),
  });

  expect(result).toEqual({ ok: false, reason: "forbidden" });
  expect(await activeToken(boardId)).toBe("token-old");
});

test("非公開にするのと同時に再発行しても、非公開のあとの設定で確かめ、再発行しない", async () => {
  const { boardId } = await setup();

  const result = await whileLocked({
    boardId,
    change: async (tx) => {
      await tx
        .update(board)
        .set({ isPublic: false })
        .where(eq(board.id, boardId));
    },
    operation: () => reissueInviteToken({ boardId, userId: "admin-1" }),
  });

  expect(result).toEqual({ ok: false, reason: "board_not_public" });
  expect(await activeToken(boardId)).toBe("token-old");
});

test("降格と同時に掲示板設定を保存しても、降格のあとのロールで確かめ、書き換えない", async () => {
  const { boardId } = await setup();

  const result = await whileLocked({
    boardId,
    change: demote(boardId),
    operation: () =>
      updateBoardSettings({
        boardId,
        userId: "admin-1",
        name: "書き換え",
        isPublic: false,
      }),
  });

  expect(result).toEqual({ ok: false, reason: "forbidden" });
  const [found] = await testDb
    .select()
    .from(board)
    .where(eq(board.id, boardId));
  expect(found).toMatchObject({ name: "中野のボード", isPublic: true });
});

test("同時に 2 回再発行しても、有効な招待リンクは 1 つで、2 回とも成功する", async () => {
  const { boardId } = await setup();
  let issued = 0;
  const reissue = makeReissueInviteToken({
    unitOfWork,
    generateInviteToken: () => {
      issued += 1;
      return `token-${issued}`;
    },
    appBaseUrl: "https://tackup.example.com",
  });

  const results = await Promise.all([
    reissue({ boardId, userId: "admin-1" }),
    reissue({ boardId, userId: "admin-1" }),
  ]);

  expect(results.every((result) => result.ok)).toBe(true);
  const active = await testDb
    .select()
    .from(inviteToken)
    .where(
      and(eq(inviteToken.boardId, boardId), isNull(inviteToken.revokedAt)),
    );
  expect(active).toHaveLength(1);
});
