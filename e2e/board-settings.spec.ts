import { expect, type Page, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { boardMember } from "../src/modules/board/infrastructure/schema";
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
