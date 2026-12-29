import { customEmojiLimits } from "@projectflare/core/domain/custom-emoji";

/** A name from a file's: `Party Parrot.gif` → `party-parrot`, cut to the 32 characters a name may have. */
export function customEmojiNameFromFile(filename: string): string {
  return filename
    .replace(/\.[^.]*$/, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|-+$/g, "")
    .slice(0, customEmojiLimits.nameLength);
}

/** How a name is shown: `:ship-it:`. */
export const customEmojiLabel = (name: string) => `:${name}:`;
