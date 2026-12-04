import type { Board } from "./board";
import type { BoardMember, Role } from "./board-member";
import type { InviteToken } from "./invite-token";

export type CreateBoardData = {
  name: string;
  isPublic: boolean;
};

export type UpdateBoardData = {
  id: string;
  name: string;
  isPublic: boolean;
};

export type AddMemberData = {
  boardId: string;
  userId: string;
  role: Role;
};

export type AddInviteTokenData = {
  boardId: string;
  token: string;
};

export interface BoardRepository {
  create(data: CreateBoardData): Promise<Board>;
  /** 掲示板名と公開設定を書き換える。掲示板がなければ `null`。 */
  update(data: UpdateBoardData): Promise<Board | null>;
  /** 掲示板を消す。メンバーと招待リンクも一緒に消える（外部キーの `ON DELETE CASCADE`）。掲示物があれば DB が止める（`ON DELETE RESTRICT`）ので、先に `hasPosts` で確かめる。 */
  delete(boardId: string): Promise<void>;
  /** 掲示物（撤去済み・下書きを含む）が 1 件でもあるか。 */
  hasPosts(boardId: string): Promise<boolean>;
  addMember(data: AddMemberData): Promise<void>;
  addInviteToken(data: AddInviteTokenData): Promise<void>;
  findById(boardId: string): Promise<Board | null>;
  /** 掲示板の行をロックして返す。トランザクションが終わるまで、同じ掲示板をロックするほかの処理を待たせる。数の上限など、DB の制約で表せない決まりを確かめる前に呼ぶ。 */
  lockById(boardId: string): Promise<Board | null>;
  /** 掲示板を作った順ではなく、所属した日時（BoardMember.createdAt）の新しい順に返す。 */
  findAllByUserId(userId: string): Promise<Board[]>;
  findMember(boardId: string, userId: string): Promise<BoardMember | null>;
  /** 失効していない（`revokedAt` が `null` の）招待リンクを返す。有効な招待リンクは掲示板ごとに1つまで。 */
  findActiveInviteToken(boardId: string): Promise<InviteToken | null>;
  /** 失効していない招待リンクのトークンから、掲示板を探す。公開設定は見ない。 */
  findByActiveInviteToken(token: string): Promise<Board | null>;
  /** 掲示板の有効な招待リンクを失効させる。すでに失効している招待リンクの `revokedAt` は変えない。有効な招待リンクがなければ何もしない。 */
  revokeActiveInviteToken(boardId: string): Promise<void>;
}
