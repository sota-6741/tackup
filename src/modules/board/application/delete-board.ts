import type { BoardRepository } from "@/modules/board/domain/board-repository";
import type { UnitOfWork } from "@/shared/domain/unit-of-work";
import { lockBoardForAdmin } from "./lock-board-for-admin";

type Deps = {
  unitOfWork: UnitOfWork<{ boardRepository: BoardRepository }>;
};

export type DeleteBoardInput = { boardId: string; userId: string };

export type DeleteBoardResult =
  | { ok: true }
  | {
      ok: false;
      reason: "board_not_found" | "forbidden" | "board_has_posts";
    };

/**
 * 掲示物（撤去済みを含む）が 1 件でもある掲示板は消さない。過去の掲示物の記録を失わないため（要件 21）。
 * 掲示物の登録も同じ掲示板の行をロックするので、同時に登録されても、掲示物のある掲示板は消えない。
 */
export function makeDeleteBoard({ unitOfWork }: Deps) {
  return async function deleteBoard({
    boardId,
    userId,
  }: DeleteBoardInput): Promise<DeleteBoardResult> {
    return unitOfWork.run<DeleteBoardResult>(async ({ boardRepository }) => {
      const locked = await lockBoardForAdmin({
        boardRepository,
        boardId,
        userId,
      });
      if (!locked.ok) return locked;
      if (await boardRepository.hasPosts(boardId)) {
        return { ok: false, reason: "board_has_posts" };
      }

      await boardRepository.delete(boardId);
      return { ok: true };
    });
  };
}
