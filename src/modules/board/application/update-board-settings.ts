import type { Board, BoardNameError } from "@/modules/board/domain/board";
import { parseBoardName } from "@/modules/board/domain/board";
import type { BoardRepository } from "@/modules/board/domain/board-repository";
import type { UnitOfWork } from "@/shared/domain/unit-of-work";
import { lockBoardForAdmin } from "./lock-board-for-admin";

type Deps = {
  unitOfWork: UnitOfWork<{ boardRepository: BoardRepository }>;
};

export type UpdateBoardSettingsInput = {
  boardId: string;
  userId: string;
  name: string;
  isPublic: boolean;
};

export type UpdateBoardSettingsResult =
  | { ok: true; board: Board }
  | { ok: false; reason: "board_not_found" | "forbidden" | BoardNameError };

/** 公開設定は即時に反映する。招待リンクには触れないので、非公開から公開に戻すと、前の招待リンクがまた使える。 */
export function makeUpdateBoardSettings({ unitOfWork }: Deps) {
  return async function updateBoardSettings({
    boardId,
    userId,
    name,
    isPublic,
  }: UpdateBoardSettingsInput): Promise<UpdateBoardSettingsResult> {
    const boardName = parseBoardName(name);
    if (!boardName.ok) return boardName;

    return unitOfWork.run<UpdateBoardSettingsResult>(
      async ({ boardRepository }) => {
        const locked = await lockBoardForAdmin({
          boardRepository,
          boardId,
          userId,
        });
        if (!locked.ok) return locked;

        const board = await boardRepository.update({
          id: boardId,
          name: boardName.name,
          isPublic,
        });
        // 行をロックしているので、ここで消えていることはない。
        if (!board)
          throw new Error(`ロックした掲示板を書き換えられません: ${boardId}`);
        return { ok: true, board };
      },
    );
  };
}
