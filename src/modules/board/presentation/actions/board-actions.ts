"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createBoard,
  deleteBoard,
  getBoard,
  reissueInviteToken,
  updateBoardSettings,
} from "@/di/board";
import { getSession } from "@/modules/auth/presentation/utils/session";
import type { CreateBoardResult } from "@/modules/board/application/create-board";
import type { DeleteBoardResult } from "@/modules/board/application/delete-board";
import type { GetBoardResult } from "@/modules/board/application/get-board";
import type { ReissueInviteTokenResult } from "@/modules/board/application/reissue-invite-token";
import type { UpdateBoardSettingsResult } from "@/modules/board/application/update-board-settings";
import { BOARD_NAME_MAX_LENGTH } from "@/modules/board/domain/board";
import type { RateLimited } from "@/shared/domain/rate-limiter";
import type {
  ActionFailureReason,
  ActionResult,
} from "@/shared/presentation/utils/action-result";
import { RATE_LIMITED_MESSAGE } from "@/shared/presentation/utils/messages";

export type CreateBoardState = {
  error: string | null;
  values: {
    name: string;
    isPublic: boolean;
  };
};

const CREATE_BOARD_ERROR_MESSAGES: Record<
  Extract<CreateBoardResult | RateLimited, { ok: false }>["reason"],
  string
> = {
  rate_limited: RATE_LIMITED_MESSAGE,
  name_empty: "掲示板名を入力してください。",
  name_too_long: `掲示板名は${BOARD_NAME_MAX_LENGTH}文字以内で入力してください`,
};

export async function createBoardAction(
  _previousState: CreateBoardState,
  formData: FormData,
): Promise<CreateBoardState> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const nameValue = formData.get("name");
  const name = typeof nameValue === "string" ? nameValue : "";
  const isPublic = formData.get("visibility") === "public";
  const values = { name, isPublic };

  const result = await createBoard({
    name,
    isPublic,
    userId: session.user.id,
  });
  if (!result.ok) {
    return { error: CREATE_BOARD_ERROR_MESSAGES[result.reason], values };
  }

  revalidatePath("/boards", "layout");
  redirect(`/boards/${result.board.id}`);
}

export type ReissueInviteTokenActionResult =
  | { ok: true; inviteUrl: string }
  | { ok: false; error: string };

const REISSUE_INVITE_TOKEN_ERROR_MESSAGES: Record<
  Extract<ReissueInviteTokenResult | RateLimited, { ok: false }>["reason"],
  string
> = {
  rate_limited: RATE_LIMITED_MESSAGE,
  board_not_found: "再発行できませんでした。",
  forbidden: "再発行できませんでした。",
  board_not_public: "再発行できませんでした。",
};

export async function reissueInviteTokenAction(
  boardId: unknown,
): Promise<ReissueInviteTokenActionResult> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (typeof boardId !== "string") {
    return {
      ok: false,
      error: REISSUE_INVITE_TOKEN_ERROR_MESSAGES.board_not_found,
    };
  }

  const result = await reissueInviteToken({
    boardId,
    userId: session.user.id,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: REISSUE_INVITE_TOKEN_ERROR_MESSAGES[result.reason],
    };
  }

  revalidatePath(`/boards/${boardId}`);
  return { ok: true, inviteUrl: result.inviteUrl };
}

const COPY_FAILED = "コピーできませんでした。画面を読み込み直してください。";

const CURRENT_INVITE_URL_ERROR_MESSAGES: Record<
  ActionFailureReason<GetBoardResult> | "board_not_public",
  string
> = {
  invalid_input: COPY_FAILED,
  rate_limited: RATE_LIMITED_MESSAGE,
  board_not_found: COPY_FAILED,
  forbidden: COPY_FAILED,
  board_not_public:
    "この掲示板は非公開になったため、招待リンクはありません。画面を読み込み直してください。",
};

/** 画面を開いたあとに再発行されていても、今の招待リンクを返す。コピーの直前に呼ぶ。 */
export async function getCurrentInviteUrlAction(
  boardId: unknown,
): Promise<ActionResult<{ inviteUrl: string }>> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (typeof boardId !== "string") {
    return {
      ok: false,
      error: CURRENT_INVITE_URL_ERROR_MESSAGES.invalid_input,
    };
  }

  const result = await getBoard({ boardId, userId: session.user.id });
  if (!result.ok) {
    return {
      ok: false,
      error: CURRENT_INVITE_URL_ERROR_MESSAGES[result.reason],
    };
  }
  if (result.inviteUrl === null) {
    return {
      ok: false,
      error: CURRENT_INVITE_URL_ERROR_MESSAGES.board_not_public,
    };
  }
  return { ok: true, inviteUrl: result.inviteUrl };
}

export type UpdateBoardSettingsState = {
  /** 掲示板名の決まりに合わないとき。名前の欄に出す。 */
  nameError: string | null;
  /** そのほかの失敗。保存のボタンの近くに出す。 */
  error: string | null;
  saved: boolean;
  values: { name: string; isPublic: boolean };
};

const SAVE_FAILED = "保存できませんでした。画面を読み込み直してください。";

const UPDATE_BOARD_SETTINGS_ERROR_MESSAGES: Record<
  ActionFailureReason<UpdateBoardSettingsResult>,
  string
> = {
  invalid_input: SAVE_FAILED,
  rate_limited: RATE_LIMITED_MESSAGE,
  board_not_found: SAVE_FAILED,
  forbidden: SAVE_FAILED,
  name_empty: CREATE_BOARD_ERROR_MESSAGES.name_empty,
  name_too_long: CREATE_BOARD_ERROR_MESSAGES.name_too_long,
};

const NAME_ERRORS = new Set(["name_empty", "name_too_long"]);

/** `boardId` は、フォームの側で `bind` して渡す。 */
export async function updateBoardSettingsAction(
  boardId: unknown,
  _previousState: UpdateBoardSettingsState,
  formData: FormData,
): Promise<UpdateBoardSettingsState> {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const nameValue = formData.get("name");
  const name = typeof nameValue === "string" ? nameValue : "";
  const visibility = formData.get("visibility");
  const isPublic = visibility === "public";
  const values = { name, isPublic };
  // 値がないときに非公開として保存すると、公開の掲示板の招待リンクが黙って使えなくなる。
  if (
    typeof boardId !== "string" ||
    (visibility !== "public" && visibility !== "private")
  ) {
    return {
      nameError: null,
      error: UPDATE_BOARD_SETTINGS_ERROR_MESSAGES.invalid_input,
      saved: false,
      values,
    };
  }

  const result = await updateBoardSettings({
    boardId,
    userId: session.user.id,
    name,
    isPublic,
  });
  if (!result.ok) {
    const message = UPDATE_BOARD_SETTINGS_ERROR_MESSAGES[result.reason];
    const isNameError = NAME_ERRORS.has(result.reason);
    return {
      nameError: isNameError ? message : null,
      error: isNameError ? null : message,
      saved: false,
      values,
    };
  }

  // サイドバーと掲示板ボードの見出しに掲示板名が出るので、/boards の下をすべて読み込み直させる。
  revalidatePath("/boards", "layout");
  return {
    nameError: null,
    error: null,
    saved: true,
    values: { name: result.board.name, isPublic: result.board.isPublic },
  };
}

const DELETE_FAILED = "削除できませんでした。画面を読み込み直してください。";

const DELETE_BOARD_ERROR_MESSAGES: Record<
  ActionFailureReason<DeleteBoardResult>,
  string
> = {
  invalid_input: DELETE_FAILED,
  rate_limited: RATE_LIMITED_MESSAGE,
  board_not_found: DELETE_FAILED,
  forbidden: DELETE_FAILED,
  board_has_posts: "掲示物（撤去済みを含む）がある掲示板は削除できません。",
};

/** 成功したら、所属するほかの掲示板へ振り分ける（/boards）。 */
export async function deleteBoardAction(
  boardId: unknown,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (typeof boardId !== "string") {
    return { ok: false, error: DELETE_BOARD_ERROR_MESSAGES.invalid_input };
  }

  const result = await deleteBoard({ boardId, userId: session.user.id });
  if (!result.ok) {
    return { ok: false, error: DELETE_BOARD_ERROR_MESSAGES[result.reason] };
  }

  revalidatePath("/boards", "layout");
  redirect("/boards");
}
