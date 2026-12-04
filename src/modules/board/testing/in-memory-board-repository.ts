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

/** 掲示物は post の機能が持つので、掲示物があるかどうかは `postBoardIds` に掲示板の ID を入れて表す。 */
export function makeInMemoryBoardRepository() {
  const boards: Board[] = [];
  const members: BoardMember[] = [];
  const inviteTokens: InviteToken[] = [];
  const postBoardIds = new Set<string>();

  async function create(data: CreateBoardData): Promise<Board> {
    const now = new Date();
    const board: Board = {
      id: `board-${boards.length + 1}`,
      ...data,
      createdAt: now,
      updatedAt: now,
    };
    boards.push(board);
    return board;
  }

  async function update({
    id,
    name,
    isPublic,
  }: UpdateBoardData): Promise<Board | null> {
    // Drizzle の実装と同じく、書き換えたあとの新しいオブジェクトを返す。前に読んだオブジェクトは変えない。
    const index = boards.findIndex((item) => item.id === id);
    if (index === -1) return null;
    const updated = { ...boards[index], name, isPublic, updatedAt: new Date() };
    boards[index] = updated;
    return updated;
  }

  async function deleteBoard(boardId: string): Promise<void> {
    const index = boards.findIndex((board) => board.id === boardId);
    if (index !== -1) boards.splice(index, 1);
    for (let i = members.length - 1; i >= 0; i -= 1) {
      if (members[i].boardId === boardId) members.splice(i, 1);
    }
    for (let i = inviteTokens.length - 1; i >= 0; i -= 1) {
      if (inviteTokens[i].boardId === boardId) inviteTokens.splice(i, 1);
    }
  }

  async function hasPosts(boardId: string): Promise<boolean> {
    return postBoardIds.has(boardId);
  }

  async function addMember(data: AddMemberData): Promise<void> {
    members.push({ ...data, createdAt: new Date() });
  }

  async function addInviteToken(data: AddInviteTokenData): Promise<void> {
    inviteTokens.push({
      id: `invite-token-${inviteTokens.length + 1}`,
      ...data,
      revokedAt: null,
      createdAt: new Date(),
    });
  }

  async function findById(boardId: string): Promise<Board | null> {
    return boards.find((board) => board.id === boardId) ?? null;
  }

  async function findAllByUserId(userId: string): Promise<Board[]> {
    const sortedMembers = members
      .filter((member) => member.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const result: Board[] = [];
    for (const member of sortedMembers) {
      const board = boards.find((board) => board.id === member.boardId);
      if (board) result.push(board);
    }
    return result;
  }

  async function findMember(
    boardId: string,
    userId: string,
  ): Promise<BoardMember | null> {
    return (
      members.find(
        (member) => member.boardId === boardId && member.userId === userId,
      ) ?? null
    );
  }

  async function findActiveInviteToken(
    boardId: string,
  ): Promise<InviteToken | null> {
    return (
      inviteTokens.find(
        (inviteToken) =>
          inviteToken.boardId === boardId && inviteToken.revokedAt === null,
      ) ?? null
    );
  }

  async function findByActiveInviteToken(token: string): Promise<Board | null> {
    const active = inviteTokens.find(
      (inviteToken) =>
        inviteToken.token === token && inviteToken.revokedAt === null,
    );
    return boards.find((board) => board.id === active?.boardId) ?? null;
  }

  async function revokeActiveInviteToken(boardId: string): Promise<void> {
    const now = new Date();
    for (const [index, inviteToken] of inviteTokens.entries()) {
      if (inviteToken.boardId === boardId && inviteToken.revokedAt === null) {
        inviteTokens[index] = { ...inviteToken, revokedAt: now };
      }
    }
  }

  const repository: BoardRepository = {
    create,
    update,
    delete: deleteBoard,
    hasPosts,
    addMember,
    addInviteToken,
    findById,
    lockById: findById,
    findAllByUserId,
    findMember,
    findActiveInviteToken,
    findByActiveInviteToken,
    revokeActiveInviteToken,
  };

  return { repository, boards, members, inviteTokens, postBoardIds };
}
