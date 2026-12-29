import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "ادامهٔ مطلب",
  collapse: "نمایش کمتر",
  write: "نوشتن دیدگاه",
  send: "ارسال دیدگاه",
  editComment: "ویرایش دیدگاه",
  edited: "ویرایش‌شده",
  reactions: "واکنش‌ها",
  addReaction: "افزودن واکنش",
  searchEmoji: "جستجوی ایموجی",
  emojiLoading: "در حال بارگذاری ایموجی‌ها…",
  noEmojiFound: "ایموجی‌ای پیدا نشد",
  emojiSearchFailed: "بارگذاری ایموجی‌ها ممکن نشد",
  reactedBy: "{{names}} با {{emoji}} واکنش نشان داد",
  you: "شما",
  reaction: {
    "+1": "پسندیدن",
    "-1": "نپسندیدن",
    laugh: "خنده",
    hooray: "هورا",
    confused: "گیج",
    heart: "قلب",
    rocket: "موشک",
    eyes: "چشم‌ها",
  },
} satisfies LocaleTranslation<typeof commentJa, "fa">;
