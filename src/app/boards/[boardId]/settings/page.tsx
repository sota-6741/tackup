import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getBoard } from "@/di/board";
import { getSession } from "@/modules/auth/presentation/utils/session";
import { BoardSettingsForm } from "@/modules/board/presentation/components/board-settings-form";
import { DeleteBoardSection } from "@/modules/board/presentation/components/delete-board-section";

export default async function BoardSettingsPage({
  params,
}: PageProps<"/boards/[boardId]/settings">) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { boardId } = await params;
  const result = await getBoard({ boardId, userId: session.user.id });
  // poster には、管理の画面があることも知らせない。
  if (!result.ok || result.role !== "admin") notFound();
  const { board } = result;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <Link
          href={`/boards/${board.id}`}
          className="self-start break-words text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          {board.name}
        </Link>
        <h1 className="font-semibold text-2xl tracking-tight">掲示板設定</h1>
      </header>
      <BoardSettingsForm
        boardId={board.id}
        name={board.name}
        isPublic={board.isPublic}
      />
      <DeleteBoardSection boardId={board.id} name={board.name} />
    </div>
  );
}
