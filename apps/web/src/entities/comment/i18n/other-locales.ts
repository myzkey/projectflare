import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { commentJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English. */
export const commentOtherLocales = {
  ar: {
    title: "التعليقات",
    empty: "لا توجد تعليقات بعد.",
    write: "اكتب تعليقًا",
  },
  de: {
    title: "Kommentare",
    empty: "Noch keine Kommentare.",
    write: "Kommentar schreiben",
  },
  "es-419": {
    title: "Comentarios",
    empty: "Aún no hay comentarios.",
    showMore: "Mostrar más comentarios",
    expand: "Leer más",
    collapse: "Mostrar menos",
    write: "Escribir comentario",
  },
  "es-ES": {
    title: "Comentarios",
    empty: "Aún no hay comentarios.",
    showMore: "Mostrar más comentarios",
    expand: "Leer más",
    collapse: "Mostrar menos",
    write: "Escribir comentario",
  },
  eu: {
    title: "Iruzkinak",
    empty: "Ez dago iruzkinik oraindik.",
    write: "Idatzi iruzkina",
  },
  fa: {
    title: "دیدگاه‌ها",
    empty: "هنوز دیدگاهی نیست.",
    write: "نوشتن دیدگاه",
  },
  fr: {
    title: "Commentaires",
    empty: "Aucun commentaire pour le moment.",
    showMore: "Afficher plus de commentaires",
    expand: "Lire la suite",
    collapse: "Afficher moins",
    write: "Écrire un commentaire",
  },
  id: {
    title: "Komentar",
    empty: "Belum ada komentar.",
    write: "Tulis komentar",
  },
  ko: {
    title: "댓글",
    empty: "아직 댓글이 없습니다.",
    showMore: "댓글 더 보기",
    expand: "더 읽기",
    collapse: "접기",
    write: "댓글 작성",
  },
  nb: {
    title: "Kommentarer",
    empty: "Ingen kommentarer ennå.",
    write: "Skriv kommentar",
  },
  pl: {
    title: "Komentarze",
    empty: "Brak komentarzy.",
    write: "Napisz komentarz",
  },
  "pt-BR": {
    title: "Comentários",
    empty: "Nenhum comentário ainda.",
    write: "Escrever comentário",
  },
  th: {
    title: "ความคิดเห็น",
    empty: "ยังไม่มีความคิดเห็น",
    write: "เขียนความคิดเห็น",
  },
  "zh-CN": {
    title: "评论",
    empty: "暂无评论。",
    showMore: "显示更多评论",
    expand: "阅读全文",
    collapse: "收起",
    write: "写评论",
  },
  "zh-TW": {
    title: "留言",
    empty: "尚無留言。",
    showMore: "顯示更多留言",
    expand: "閱讀更多",
    collapse: "收合",
    write: "撰寫留言",
  },
} satisfies OtherLocaleTranslations<typeof commentJa>;
