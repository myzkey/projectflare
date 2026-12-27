import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "پروژهٔ جدید",
  details: "جزئیات",
  name: "نام پروژه",
  slug: "URL",
  slugHelp: "در {{path}} باز می‌شود.",
  slugRule: "حروف کوچک انگلیسی، رقم و خط تیره، حداکثر 50 نویسه، بدون خط تیره در ابتدا یا انتها.",
  slugTaken: "پروژهٔ دیگری از این URL استفاده می‌کند.",
  description: "توضیح",
  startsOn: "تاریخ شروع",
  dueOn: "تاریخ پایان",
  members: "اعضا",
  membersHelp: "شما مدیر این پروژه می‌شوید. انتخاب کنید چه کسانی با شما می‌پیوندند و نقششان چیست.",
  noOneElse: "هنوز کس دیگری در سازمان نیست. بعداً می‌توانید افراد را دعوت کنید.",
  workspaceRole: "{{role}} سازمان",
  adminEverywhere: "مدیر همهٔ پروژه‌ها",
  notAdded: "افزوده نشود",
  create: "ایجاد پروژه",
  created: "{{name}} ایجاد شد.",
  adminsOnly: "فقط مالکان و مدیران سازمان می‌توانند پروژه ایجاد کنند.",
} satisfies LocaleTranslation<typeof projectJa, "fa">;
