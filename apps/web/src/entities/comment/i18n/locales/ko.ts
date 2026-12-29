import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "더 읽기",
  collapse: "접기",
  write: "댓글 작성",
  send: "댓글 보내기",
  editComment: "댓글 편집",
  edited: "편집됨",
  reactions: "반응",
  addReaction: "반응 추가",
  searchEmoji: "이모지 검색",
  emojiLoading: "이모지를 불러오는 중…",
  noEmojiFound: "이모지를 찾을 수 없습니다",
  emojiSearchFailed: "이모지를 불러올 수 없습니다",
  reactedBy: "{{names}}님이 {{emoji}}(으)로 반응했습니다",
  you: "나",
  reaction: {
    "+1": "좋아요",
    "-1": "싫어요",
    laugh: "웃음",
    hooray: "축하",
    confused: "혼란",
    heart: "하트",
    rocket: "로켓",
    eyes: "눈",
  },
} satisfies LocaleTranslation<typeof commentJa, "ko">;
