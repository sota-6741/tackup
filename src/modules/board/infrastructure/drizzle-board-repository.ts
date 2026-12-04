import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Board } from "@/modules/board/domain/board";
import type { BoardMember } from "@/modules/board/domain/board-member";
import type {
  AddInviteTokenData,
  AddMemberData,
  BoardRepository,
  CreateBoardData,
  UpdateBoardData,
} from "@/modules/board/domain/board-repository";
import type { InviteToken } from "@/modules/board/domain/invite-token";
import { post } from "@/modules/post/infrastructure/schema";
import { withSafeDatabaseErrors } from "@/shared/infrastructure/database-error";
import type { DbExecutor } from "@/shared/infrastructure/db";
import { board, boardMember, inviteToken } from "./schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL から来る招待リンクのトークン。NUL 文字などを含む値で検索すると Postgres がエラーを投げるので、発行するトークンに使う文字だけを通す。 */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

/** board.id は uuid 型の列なので、UUID 形式でない値で検索すると Postgres がエラーを投げる。検索前にこれで弾き、見つからない扱いにする。 */
function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function makeDrizzleBoardRepository(db: DbExecutor): BoardRepository {
  async function create(data: CreateBoardData): Promise<Board> {
    const [created] = await db.insert(board).values(data).returning();
    return created;
  }

  async function update({
    id,
    name,
    isPublic,
  }: UpdateBoardData): Promise<Board | null> {
    if (!isUuid(id)) return null;
    const [updated] = await db
      .update(board)
      .set({ name, isPublic })
      .where(eq(board.id, id))
      .returning();
    return updated ?? null;
  }

  async function deleteBoard(boardId: string): Promise<void> {
    if (!isUuid(boardId)) return;
    await db.delete(board).where(eq(board.id, boardId));
  }

  async function hasPosts(boardId: string): Promise<boolean> {
    if (!isUuid(boardId)) return false;
    const [found] = await db
      .select({ id: post.id })
      .from(post)
      .where(eq(post.boardId, boardId))
      .limit(1);
    return found !== undefined;
  }

  async function addMember(data: AddMemberData): Promise<void> {
    await db.insert(boardMember).values(data);
  }

  async function addInviteToken(data: AddInviteTokenData): Promise<void> {
    await db.insert(inviteToken).values(data);
  }

  async function findById(boardId: string): Promise<Board | null> {
    if (!isUuid(boardId)) return null;
    const [found] = await db.select().from(board).where(eq(board.id, boardId));
    return found ?? null;
  }

  /** `FOR UPDATE` だと、この掲示板を参照する行（メンバーや掲示物）の追加まで待たせてしまう。同じロックを取る処理だけを待たせればよいので、`FOR NO KEY UPDATE` にする。 */
  async function lockById(boardId: string): Promise<Board | null> {
    if (!isUuid(boardId)) return null;
    const [found] = await db
      .select()
      .from(board)
      .where(eq(board.id, boardId))
      .for("no key update");
    return found ?? null;
  }

  async function findAllByUserId(userId: string): Promise<Board[]> {
    const rows = await db
      .select({ board })
      .from(boardMember)
      .innerJoin(board, eq(board.id, boardMember.boardId))
      .where(eq(boardMember.userId, userId))
      .orderBy(desc(boardMember.createdAt));
    return rows.map((row) => row.board);
  }

  async function findMember(
    boardId: string,
    userId: string,
  ): Promise<BoardMember | null> {
    if (!isUuid(boardId)) return null;
    const [found] = await db
      .select()
      .from(boardMember)
      .where(
        and(eq(boardMember.boardId, boardId), eq(boardMember.userId, userId)),
      );
    return found ?? null;
  }

  async function findActiveInviteToken(
    boardId: string,
  ): Promise<InviteToken | null> {
    if (!isUuid(boardId)) return null;
    const [found] = await db
      .select()
      .from(inviteToken)
      .where(
        and(eq(inviteToken.boardId, boardId), isNull(inviteToken.revokedAt)),
      );
    return found ?? null;
  }

  async function findByActiveInviteToken(token: string): Promise<Board | null> {
    if (!TOKEN_PATTERN.test(token)) return null;
    const [found] = await db
      .select({ board })
      .from(inviteToken)
      .innerJoin(board, eq(board.id, inviteToken.boardId))
      .where(and(eq(inviteToken.token, token), isNull(inviteToken.revokedAt)));
    return found?.board ?? null;
  }

  /** 失効の時刻は、created_at の既定値と同じく DB の時計で記録する。 */
  async function revokeActiveInviteToken(boardId: string): Promise<void> {
    if (!isUuid(boardId)) return;
    await db
      .update(inviteToken)
      .set({ revokedAt: sql`now()` })
      .where(
        and(eq(inviteToken.boardId, boardId), isNull(inviteToken.revokedAt)),
      );
  }

  return withSafeDatabaseErrors({
    create,
    update,
    delete: deleteBoard,
    hasPosts,
    addMember,
    addInviteToken,
    findById,
    lockById,
    findAllByUserId,
    findMember,
    findActiveInviteToken,
    findByActiveInviteToken,
    revokeActiveInviteToken,
  });
}
