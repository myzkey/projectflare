import type { TranslationOf } from "@/shared/i18n";
import type { commentJa } from "./ja";

export const commentEn = {
  expand: "Read more",
  collapse: "Show less",
  write: "Write a comment",
  send: "Send comment",
  editComment: "Edit comment",
  edited: "edited",
  reactions: "Reactions",
  addReaction: "Add reaction",
  searchEmoji: "Search emoji",
  emojiLoading: "Loading emoji…",
  noEmojiFound: "No emoji found",
  emojiSearchFailed: "Couldn't load emoji",
  reactedBy: "{{names}} reacted with {{emoji}}",
  you: "You",
  reaction: {
    "+1": "Thumbs up",
    "-1": "Thumbs down",
    laugh: "Laugh",
    hooray: "Hooray",
    confused: "Confused",
    heart: "Heart",
    rocket: "Rocket",
    eyes: "Eyes",
  },
} as const satisfies TranslationOf<typeof commentJa>;
