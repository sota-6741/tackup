import { ORIGINAL_CONTENT_TYPES } from "@/modules/post/domain/original-file";
import {
  MAX_SIZE_MB,
  type OriginalFile,
} from "@/modules/post/presentation/hooks/use-original-file";
import { Input } from "@/shared/presentation/components/ui/input";
import { Label } from "@/shared/presentation/components/ui/label";

export function OriginalFileField({
  id,
  label,
  original,
  onChange,
  disabled,
}: {
  id: string;
  label: React.ReactNode;
  original: OriginalFile;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  disabled: boolean;
}) {
  const messageId = `${id}-message`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="file"
        accept={ORIGINAL_CONTENT_TYPES.join(",")}
        onChange={onChange}
        disabled={disabled}
        aria-invalid={original.status === "error" ? true : undefined}
        aria-describedby={messageId}
      />
      {original.status === "error" ? (
        <p id={messageId} role="alert" className="text-destructive text-sm">
          {original.message}
        </p>
      ) : (
        <p id={messageId} className="text-muted-foreground text-sm">
          {original.status === "generating"
            ? "サムネイルを作成中…"
            : `PDF・JPEG・PNG・WebP（${MAX_SIZE_MB}MB まで）`}
        </p>
      )}
      {original.status === "ready" && (
        // biome-ignore lint/performance/noImgElement: blob: の URL は next/image で最適化できない
        <img
          src={original.previewUrl}
          alt="サムネイル"
          width={original.thumbnail.width}
          height={original.thumbnail.height}
          className="h-auto max-h-80 w-auto max-w-full self-start rounded-md border"
        />
      )}
    </div>
  );
}
