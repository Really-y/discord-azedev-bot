import { createTranslator } from "./translate.js";

const az = {
  title: "🛍️ Mağaza",
  balance: "Balansın: **{balance} AzC**",
  empty:
    "Mağazada hələ rol yoxdur. Rol əlavə olunana qədər xalların itmir, yığılır.",
  line: "**{name}** · {price} AzC",
  role_body: "{role} rolu",
  blocked_already_owned: "Səndə artıq var",
  blocked_role_unavailable: "Hazırda almaq olmur",
  blocked_too_poor: "{missing} AzC çatmır",
  buy: "{name} · {price}",
  confirm_title: "Alışı təsdiqlə",
  confirm_body:
    "**{name}** · {price} AzC\nBalansın: {balance} AzC → **{after} AzC**",
  confirm: "Al",
  back: "Geri",
  bought_title: "Alış tamamlandı",
  bought_body: "**{name}** artıq sənindir. Balansın: **{balance} AzC**",
  refused_title: "Alış baş tutmadı",
  refused_not_found: "Bu məhsul artıq mağazada yoxdur.",
  refused_same_name:
    "Bu adda bir neçə məhsul var. Yazarkən açılan siyahıdan lazım olanı seç.",
  refused_already_owned: "Bu rol səndə artıq var.",
  refused_role_unavailable:
    "Bot bu rolu hazırda verə bilmir. Adminə xəbər ver, xalların yerindədir.",
  refused_too_poor:
    "Bu alış üçün daha {missing} AzC lazımdır. Tapşırıqlarla yığa bilərsən: `/quests`.",
  refused_opted_out:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə mağaza bağlıdır. Yenidən qoşulmaq üçün: `/mydata resume`.",
  refused_failed: "Rol verilə bilmədi, xalların tam geri qaytarıldı.",
  added_title: "Məhsul əlavə olundu",
  added_body: "**{name}** · {price} AzC · {role}",
  removed_title: "Məhsul satışdan çıxarıldı",
  removed_body: "**{name}** artıq satılmır. Onu əvvəl alanlarda rol qalır.",
  not_added_title: "Məhsul əlavə olunmadı",
  not_removed_title: "Məhsul satışdan çıxarılmadı",
  add_name: "Ad boş ola bilməz.",
  add_full: "Mağazada ən çoxu {max} rol ola bilər. Əvvəlcə birini sil.",
  add_duplicate: "Bu rol artıq mağazada satılır.",
};

const en: Record<keyof typeof az, string> = {
  title: "🛍️ Shop",
  balance: "Your balance: **{balance} AzC**",
  empty:
    "There are no roles in the shop yet. Your points stay until there are.",
  line: "**{name}** · {price} AzC",
  role_body: "The {role} role",
  blocked_already_owned: "You already have it",
  blocked_role_unavailable: "Not available right now",
  blocked_too_poor: "{missing} AzC to go",
  buy: "{name} · {price}",
  confirm_title: "Confirm your purchase",
  confirm_body:
    "**{name}** · {price} AzC\nYour balance: {balance} AzC → **{after} AzC**",
  confirm: "Buy",
  back: "Back",
  bought_title: "Purchase complete",
  bought_body: "**{name}** is yours. Your balance: **{balance} AzC**",
  refused_title: "Purchase not made",
  refused_not_found: "This item is no longer in the shop.",
  refused_same_name:
    "Several items have this name. Choose the right one from the list that opens as you type.",
  refused_already_owned: "You already have this role.",
  refused_role_unavailable:
    "The bot can't give out this role right now. Please tell an admin; your points are untouched.",
  refused_too_poor:
    "You need {missing} more AzC for this. You can earn it with quests: `/quests`.",
  refused_opted_out:
    "You turned activity recording off, so the shop is closed. To join in again: `/mydata resume`.",
  refused_failed:
    "The role could not be given, so you got all your points back.",
  added_title: "Item added",
  added_body: "**{name}** · {price} AzC · {role}",
  removed_title: "Item removed",
  removed_body:
    "**{name}** is no longer sold. Members who bought it keep the role.",
  not_added_title: "Item not added",
  not_removed_title: "Item not removed",
  add_name: "The name can't be empty.",
  add_full: "The shop holds up to {max} roles. Remove one first.",
  add_duplicate: "This role is already in the shop.",
};

export const tShop = createTranslator({ az, en });
