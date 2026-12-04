import type { BoardRepository } from "@/modules/board/domain/board-repository";
import { buildInviteUrl } from "@/modules/board/domain/invite-token";
import type { UnitOfWork } from "@/shared/domain/unit-of-work";
import { lockBoardForAdmin } from "./lock-board-for-admin";

type Deps = {
  unitOfWork: UnitOfWork<{ boardRepository: BoardRepository }>;
  generateInviteToken: () => string;
  appBaseUrl: string;
};

export type ReissueInviteTokenInput = { boardId: string; userId: string };

export type ReissueInviteTokenResult =
  | { ok: true; inviteUrl: string }
  | {
      ok: false;
      reason: "board_not_found" | "forbidden" | "board_not_public";
    };

/**
 * 再発行できるのは公開掲示板だけ。非公開の掲示板の以前のリンクを無効にしたいときは、公開に戻してから再発行する。
 * 掲示板の行をロックしてから、admin であることと公開掲示板であることを確かめる。確かめた直後に降格・非公開化されても、再発行は通らない。
 * 同時に再発行されても、ロックで順に処理されるので、有効な招待リンクは 1 つのまま。
 */
export function makeReissueInviteToken({
  unitOfWork,
  generateInviteToken,
  appBaseUrl,
}: Deps) {
  return async function reissueInviteToken({
    boardId,
    userId,
  }: ReissueInviteTokenInput): Promise<ReissueInviteTokenResult> {
    const token = generateInviteToken();
    return unitOfWork.run<ReissueInviteTokenResult>(
      async ({ boardRepository }) => {
        const locked = await lockBoardForAdmin({
          boardRepository,
          boardId,
          userId,
        });
        if (!locked.ok) return locked;
        if (!locked.board.isPublic) {
          return { ok: false, reason: "board_not_public" };
        }

        // 有効な招待リンクは掲示板ごとに1つまで（一意の索引）なので、失効させてから追加する。
        await boardRepository.revokeActiveInviteToken(boardId);
        await boardRepository.addInviteToken({ boardId, token });
        return {
          ok: true,
          inviteUrl: buildInviteUrl({ baseUrl: appBaseUrl, token }),
        };
      },
    );
  };
}
