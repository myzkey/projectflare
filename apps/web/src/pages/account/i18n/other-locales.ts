import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { accountJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English. */
export const accountOtherLocales = {
  ar: {
    leave: "مغادرة",
    leaveConfirm: "هل تريد مغادرة {{name}}؟ لن تتمكن من فتح مشاريعها حتى يدعوك أحد مجددًا.",
    leaveLastOwner: "أنت المالك الوحيد لهذه المؤسسة. اجعل شخصًا آخر مالكًا أولًا.",
  },
  de: {
    leave: "Verlassen",
    leaveConfirm: "{{name}} verlassen? Du kannst die Projekte erst wieder öffnen, wenn dich jemand erneut einlädt.",
    leaveLastOwner: "Du bist der einzige Eigentümer der Organisation. Mache zuerst jemand anderen zum Eigentümer.",
  },
  "es-419": {
    leave: "Salir",
    leaveConfirm: "¿Salir de {{name}}? No podrás abrir sus proyectos hasta que alguien te vuelva a invitar.",
    leaveLastOwner: "Eres el único propietario de la organización. Primero haz propietario a otra persona.",
  },
  "es-ES": {
    leave: "Salir",
    leaveConfirm: "¿Salir de {{name}}? No podrás abrir sus proyectos hasta que alguien te vuelva a invitar.",
    leaveLastOwner: "Eres el único propietario de la organización. Primero haz propietario a otra persona.",
  },
  eu: {
    leave: "Irten",
    leaveConfirm: "{{name}} utzi nahi duzu? Ezingo dituzu bere proiektuak ireki norbaitek berriro gonbidatu arte.",
    leaveLastOwner: "Erakundearen jabe bakarra zara. Egin beste norbait jabe lehenik.",
  },
  fa: {
    leave: "ترک",
    leaveConfirm: "{{name}} را ترک می‌کنید؟ تا وقتی کسی دوباره شما را دعوت نکند، نمی‌توانید پروژه‌های آن را باز کنید.",
    leaveLastOwner: "شما تنها مالک این سازمان هستید. ابتدا شخص دیگری را مالک کنید.",
  },
  fr: {
    leave: "Quitter",
    leaveConfirm:
      "Quitter {{name}} ? Vous ne pourrez plus ouvrir ses projets tant que personne ne vous invite à nouveau.",
    leaveLastOwner: "Vous êtes le seul propriétaire de l'organisation. Nommez d'abord un autre propriétaire.",
  },
  id: {
    leave: "Keluar",
    leaveConfirm: "Keluar dari {{name}}? Anda tidak bisa membuka proyeknya sampai seseorang mengundang Anda lagi.",
    leaveLastOwner: "Anda satu-satunya pemilik organisasi ini. Jadikan orang lain pemilik terlebih dahulu.",
  },
  ko: {
    leave: "나가기",
    leaveConfirm: "{{name}}에서 나가시겠습니까? 다시 초대받을 때까지 이 조직의 프로젝트를 열 수 없습니다.",
    leaveLastOwner: "이 조직의 유일한 소유자입니다. 먼저 다른 사람을 소유자로 지정하세요.",
  },
  nb: {
    leave: "Forlat",
    leaveConfirm: "Forlate {{name}}? Du kan ikke åpne prosjektene før noen inviterer deg igjen.",
    leaveLastOwner: "Du er organisasjonens eneste eier. Gjør noen andre til eier først.",
  },
  pl: {
    leave: "Opuść",
    leaveConfirm: "Opuścić {{name}}? Nie otworzysz jej projektów, dopóki ktoś znów cię nie zaprosi.",
    leaveLastOwner: "Jesteś jedynym właścicielem organizacji. Najpierw uczyń właścicielem kogoś innego.",
  },
  pseudo: {
    leave: "[!! Leave !!]",
    leaveConfirm: "[!! Leave {{name}}? You can no longer open its projects until someone invites you again. !!]",
    leaveLastOwner: "[!! You are the organization's only owner. Make someone else an owner first. !!]",
  },
  "pt-BR": {
    leave: "Sair",
    leaveConfirm: "Sair de {{name}}? Você não poderá abrir os projetos até que alguém o convide de novo.",
    leaveLastOwner: "Você é o único proprietário da organização. Torne outra pessoa proprietária primeiro.",
  },
  th: {
    leave: "ออก",
    leaveConfirm: "ออกจาก {{name}} หรือไม่ คุณจะเปิดโปรเจกต์ขององค์กรนี้ไม่ได้จนกว่าจะมีคนเชิญอีกครั้ง",
    leaveLastOwner: "คุณเป็นเจ้าของเพียงคนเดียวขององค์กรนี้ กรุณาตั้งคนอื่นเป็นเจ้าของก่อน",
  },
  "zh-CN": {
    leave: "退出",
    leaveConfirm: "要退出 {{name}} 吗？在有人再次邀请你之前，你将无法打开它的项目。",
    leaveLastOwner: "你是该组织唯一的所有者。请先将其他人设为所有者。",
  },
  "zh-TW": {
    leave: "退出",
    leaveConfirm: "要退出 {{name}} 嗎？在有人再次邀請你之前，你將無法開啟它的專案。",
    leaveLastOwner: "你是此組織唯一的擁有者。請先將其他人設為擁有者。",
  },
} as const satisfies OtherLocaleTranslations<typeof accountJa>;
