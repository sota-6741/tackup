import type { Board } from "@/modules/board/domain/board";
import { hasRole } from "@/modules/board/domain/board-member";
import type { BoardRepository } from "@/modules/board/domain/board-repository";

export type LockBoardForAdminResult =
  | { ok: true; board: Board }
  | { ok: false; reason: "board_not_found" | "forbidden" };

/**
 * 掲示板の行をロックしてから、操作する人が admin であることを確かめる。トランザクションの中で呼ぶ。
 * メンバー（`board_member`）を書き換える処理も先にこのロックを取るので、確かめた直後に降格・削除された人の操作は通らない。
 * メンバーでない人には、ロックを取らせない（掲示物の登録などを待たせられないようにする）。ロックのあとで、もう一度確かめる。
 * 所属していない人には、掲示板の存在を知られないよう forbidden ではなく board_not_found を返す（`checkBoardAccess` と同じ）。
 */
export async function lockBoardForAdmin({
  boardRepository,
  boardId,
  userId,
}: {
  boardRepository: BoardRepository;
  boardId: string;
  userId: string;
}): Promise<LockBoardForAdminResult> {
  if (!(await boardRepository.findMember(boardId, userId))) {
    return { ok: false, reason: "board_not_found" };
  }
  const board = await boardRepository.lockById(boardId);
  if (!board) return { ok: false, reason: "board_not_found" };
  const member = await boardRepository.findMember(boardId, userId);
  if (!member) return { ok: false, reason: "board_not_found" };
  if (!hasRole(member, ["admin"])) return { ok: false, reason: "forbidden" };
  return { ok: true, board };
}
