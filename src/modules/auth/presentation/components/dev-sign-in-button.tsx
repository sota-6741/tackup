import { devSignInAction } from "@/modules/auth/presentation/actions/dev-sign-in-action";
import { Button } from "@/shared/presentation/components/ui/button";

export function DevSignInButton({ returnPath }: { returnPath: string }) {
  return (
    <form action={devSignInAction}>
      <input type="hidden" name="next" value={returnPath} />
      <Button type="submit" variant="outline">
        開発用ユーザーでサインイン
      </Button>
    </form>
  );
}
