"use client";

import { useActionState, useState } from "react";
import {
  type UpdateBoardSettingsState,
  updateBoardSettingsAction,
} from "@/modules/board/presentation/actions/board-actions";
import { Button } from "@/shared/presentation/components/ui/button";
import { BoardNameField, BoardVisibilityField } from "./board-fields";

export function BoardSettingsForm({
  boardId,
  name,
  isPublic,
}: {
  boardId: string;
  name: string;
  isPublic: boolean;
}) {
  const initialState: UpdateBoardSettingsState = {
    nameError: null,
    error: null,
    saved: false,
    values: { name, isPublic },
  };
  const [state, formAction, pending] = useActionState(
    updateBoardSettingsAction.bind(null, boardId),
    initialState,
  );
  // 保存したあとに書き換えたら、まだ保存していないので「保存しました。」を消す。
  const [edited, setEdited] = useState(false);

  return (
    <form
      action={formAction}
      onChange={() => setEdited(true)}
      onSubmit={() => setEdited(false)}
      noValidate
      className="flex flex-col gap-8"
    >
      <BoardNameField
        defaultValue={state.values.name}
        error={state.nameError}
      />
      <BoardVisibilityField defaultIsPublic={state.values.isPublic} />

      <div className="flex flex-col items-end gap-3">
        {state.error && (
          <p role="alert" className="text-destructive text-sm">
            {state.error}
          </p>
        )}
        {state.saved && !pending && !edited && (
          <p role="status" className="text-muted-foreground text-sm">
            保存しました。
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "保存中…" : "保存する"}
        </Button>
      </div>
    </form>
  );
}
