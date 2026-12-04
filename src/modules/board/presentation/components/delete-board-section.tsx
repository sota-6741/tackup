"use client";

import { useState, useTransition } from "react";
import { deleteBoardAction } from "@/modules/board/presentation/actions/board-actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/presentation/components/ui/alert-dialog";
import { Button } from "@/shared/presentation/components/ui/button";
import { Input } from "@/shared/presentation/components/ui/input";
import { Label } from "@/shared/presentation/components/ui/label";

/** 削除は元に戻せないので、掲示板名を入力させてから消す。成功すると、所属するほかの掲示板へ移る。 */
export function DeleteBoardSection({
  boardId,
  name,
}: {
  boardId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function changeOpen(next: boolean) {
    // 削除中に Esc などで閉じると、失敗したときの理由が見えなくなるため閉じさせない。
    if (!next && pending) return;
    setOpen(next);
    if (next) {
      setConfirmation("");
      setError(null);
    }
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteBoardAction(boardId);
      // 成功したときは、Server Action が /boards へ移す。
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold text-lg">掲示板の削除</h2>
      <p className="text-muted-foreground text-sm">
        メンバーと招待リンクも一緒に削除され、元に戻せません。掲示物（撤去済みを含む）がある掲示板は削除できません。
      </p>
      <AlertDialog open={open} onOpenChange={changeOpen}>
        <AlertDialogTrigger
          render={<Button variant="destructive" className="self-start" />}
        >
          掲示板を削除
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>「{name}」を削除しますか？</AlertDialogTitle>
            <AlertDialogDescription>
              削除すると元に戻せません。確認のため、掲示板名を入力してください。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="delete-board-confirmation">掲示板名</Label>
            <Input
              id="delete-board-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              disabled={pending}
            />
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>キャンセル</AlertDialogCancel>
            <AlertDialogAction
              onClick={remove}
              disabled={pending || confirmation !== name}
            >
              {pending ? "削除中…" : "削除する"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
