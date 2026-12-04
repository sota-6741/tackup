import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { boardMember } from "../src/modules/board/infrastructure/schema";
import { post } from "../src/modules/post/infrastructure/schema";
import { e2eDb } from "./support/db";
import { signIn } from "./support/sign-in";

async function createBoard(page: Page): Promise<string> {
  await page.goto("/boards/new");
  await page.getByLabel("掲示板名").fill("中野のボード");
  await page.getByRole("button", { name: "作成する" }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
  return page.url();
}

test("admin は掲示板設定で掲示板名と公開設定を変えられ、掲示板ボードにすぐ反映される", async ({
  page,
  context,
}) => {
  await signIn(context);
  const boardUrl = await createBoard(page);
  await expect(page.getByLabel("招待リンク", { exact: true })).toHaveCount(0);

  await page.getByRole("link", { name: "掲示板設定" }).click();
  await expect(page).toHaveURL(`${boardUrl}/settings`);
  await expect(page.getByLabel(/掲示板名/)).toHaveValue("中野のボード");
  await page.getByLabel(/掲示板名/).fill("中野区のボード");
  await page.getByRole("radio", { name: /^公開/ }).click();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("status")).toHaveText("保存しました。");

  await page.goto(boardUrl);
  await expect(
    page.getByRole("heading", { level: 1, name: "中野区のボード" }),
  ).toBeVisible();
  await expect(page.getByText("公開", { exact: true })).toBeVisible();
  await expect(page.getByLabel("招待リンク", { exact: true })).toBeVisible();
});

test("poster には掲示板設定へのリンクを出さず、URL を直接開いても 404 にする", async ({
  page,
  context,
}) => {
  await signIn(context);
  const boardUrl = await createBoard(page);
  const boardId = boardUrl.split("/").at(-1) ?? "";
  await e2eDb
    .update(boardMember)
    .set({ role: "poster" })
    .where(eq(boardMember.boardId, boardId));

  await page.reload();
  await expect(page.getByRole("link", { name: "掲示板設定" })).toHaveCount(0);
  const response = await page.goto(`${boardUrl}/settings`);
  expect(response?.status()).toBe(404);
});

async function confirmDelete(page: Page, name: string) {
  await page.getByRole("button", { name: "掲示板を削除" }).click();
  await page.getByLabel("掲示板名", { exact: true }).last().fill(name);
  await page.getByRole("button", { name: "削除する" }).click();
}

test("admin は掲示物のない掲示板を、掲示板名を入力して削除できる", async ({
  page,
  context,
}) => {
  await signIn(context);
  const boardUrl = await createBoard(page);
  await page.goto(`${boardUrl}/settings`);

  await confirmDelete(page, "中野のボード");

  // 所属する掲示板がなくなったので、掲示板作成へ振り分けられる。
  await expect(page).toHaveURL("/boards/new");
  const response = await page.goto(boardUrl);
  expect(response?.status()).toBe(404);
});

test("掲示物（撤去済みを含む）がある掲示板は削除できず、理由を表示する", async ({
  page,
  context,
}) => {
  await signIn(context);
  const boardUrl = await createBoard(page);
  const boardId = boardUrl.split("/").at(-1) ?? "";
  const postId = randomUUID();
  await e2eDb.insert(post).values({
    id: postId,
    publicId: postId,
    boardId,
    title: "去年の夏祭り",
    originalKey: `boards/${boardId}/posts/${postId}/original`,
    originalContentType: "application/pdf",
    originalSize: 1,
    thumbnailKey: `boards/${boardId}/posts/${postId}/thumbnail`,
    thumbnailSize: 1,
    thumbnailWidth: 800,
    thumbnailHeight: 800,
    publishFrom: new Date("2025-08-01T00:00:00Z"),
    expiresAt: new Date("2025-08-31T00:00:00Z"),
    status: "removed",
  });
  await page.goto(`${boardUrl}/settings`);

  await confirmDelete(page, "中野のボード");

  // Next.js の画面遷移の読み上げ用の要素も role="alert" なので、ダイアログの中だけを探す。
  await expect(page.getByRole("alertdialog").getByRole("alert")).toHaveText(
    "掲示物（撤去済みを含む）がある掲示板は削除できません。",
  );
  await page.goto(boardUrl);
  await expect(
    page.getByRole("heading", { level: 1, name: "中野のボード" }),
  ).toBeVisible();
});
