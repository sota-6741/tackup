"use client";

import { useActionState } from "react";
import {
  type CreateBoardState,
  createBoardAction,
} from "@/modules/board/presentation/actions/board-actions";
import { Button } from "@/shared/presentation/components/ui/button";
import { BoardNameField, BoardVisibilityField } from "./board-fields";

const initialState: CreateBoardState = {
  error: null,
  values: { name: "", isPublic: false },
};

export function CreateBoardForm() {
  const [state, formAction, pending] = useActionState(
    createBoardAction,
    initialState,
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-8">
      <BoardNameField defaultValue={state.values.name} error={state.error} />
      <BoardVisibilityField defaultIsPublic={state.values.isPublic} />

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "作成中…" : "作成する"}
        </Button>
      </div>
    </form>
  );
}
