import { parseCommentReaction } from "@projectflare/core/domain/task-collaboration";

/** One emoji of the catalog: what is given, and the words it is found by (English and Japanese). */
export type CatalogEmoji = {
  /** What a reaction with it is sent as: a quick reaction's name for its emoji, the emoji itself otherwise. */
  content: string;
  emoji: string;
  /** Its name in the viewer's language when there is one (Japanese), in English otherwise. */
  label: string;
  /** The words searched, normalized. */
  names: string[];
  tags: string[];
  order: number;
};

type DatasetEntry = {
  unicode: string;
  label: string;
  hexcode: string;
  group?: number;
  order?: number;
  tags?: string[];
};

/** Skin tone and hair swatches on their own: parts of other emoji, not reactions. */
const componentGroup = 2;

/** Folds case, width and kana (カタカナ → ひらがな), so that a search finds a name however it is typed. */
export function normalizeEmojiQuery(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60))
    .trim();
}

/** The catalog from the dataset's English and Japanese entries: only emoji the server takes as a reaction. */
function buildEmojiCatalog(english: DatasetEntry[], japanese: DatasetEntry[], preferJapanese: boolean) {
  const japaneseByCode = new Map(japanese.map((entry) => [entry.hexcode, entry]));
  const catalog: CatalogEmoji[] = [];
  for (const entry of english) {
    if (entry.group === undefined || entry.group === componentGroup) continue;
    let content: string;
    try {
      content = parseCommentReaction(entry.unicode);
    } catch {
      continue;
    }
    const ja = japaneseByCode.get(entry.hexcode);
    catalog.push({
      content,
      emoji: entry.unicode,
      label: (preferJapanese && ja?.label) || entry.label,
      names: [entry.label, ja?.label].filter((name): name is string => Boolean(name)).map(normalizeEmojiQuery),
      tags: [...(entry.tags ?? []), ...(ja?.tags ?? [])].map(normalizeEmojiQuery),
      order: entry.order ?? Number.MAX_SAFE_INTEGER,
    });
  }
  return catalog.sort((a, b) => a.order - b.order);
}

/**
 * The emoji whose names or tags hold every word of the query, best first: a name that is the query, then one that
 * starts with it, then one that holds it, then a tag; in the dataset's order within each.
 */
export function searchEmojiCatalog(catalog: CatalogEmoji[], query: string, limit = 64): CatalogEmoji[] {
  const words = normalizeEmojiQuery(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join(" ");
  const rank = (emoji: CatalogEmoji) => {
    const found = words.every(
      (word) => emoji.names.some((name) => name.includes(word)) || emoji.tags.some((tag) => tag.includes(word)),
    );
    if (!found) return null;
    if (emoji.names.includes(whole)) return 0;
    if (emoji.names.some((name) => name.startsWith(whole))) return 1;
    if (emoji.names.some((name) => name.includes(whole))) return 2;
    return 3;
  };
  return catalog
    .map((emoji) => ({ emoji, rank: rank(emoji) }))
    .filter((item): item is { emoji: CatalogEmoji; rank: number } => item.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.emoji.order - b.emoji.order)
    .slice(0, limit)
    .map((item) => item.emoji);
}

/** The dataset, loaded on the first search only (about 175 KB compressed): it is not part of the app's first load. */
export async function loadEmojiCatalog(preferJapanese: boolean): Promise<CatalogEmoji[]> {
  const [english, japanese] = await Promise.all([
    import("emojibase-data/en/compact.json"),
    import("emojibase-data/ja/compact.json"),
  ]);
  return buildEmojiCatalog(english.default as DatasetEntry[], japanese.default as DatasetEntry[], preferJapanese);
}
