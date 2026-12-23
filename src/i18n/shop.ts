import { createTranslator } from "./translate.js";

const az = {
  title: "🛍️ Mağaza",
  balance: "Balansın: **{balance} AzC**",
  freeze: "🧊 Seriya qoruyucusu",
  freeze_name: "Seriya qoruyucusu",
  freeze_body:
    "Bir gün yaza bilməsən, seriyanı saxlayır. Səndə: {freezes}/{max}. Seriyanın hər {days} günündə biri pulsuz verilir, ən çoxu {max} ədəd saxlanır.",
  line: "**{name}** · {price} AzC",
  role_body: "{role} rolu",
  blocked_already_owned: "Səndə artıq var",
  blocked_max_freezes: "Qoruyucu ehtiyatın doludur",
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
  refused_already_owned: "Bu rol səndə artıq var.",
  refused_max_freezes:
    "Qoruyucu ehtiyatın doludur. Biri istifadə olunanda yenisini ala bilərsən.",
  refused_role_unavailable:
    "Bot bu rolu hazırda verə bilmir. Adminə xəbər ver, xalların yerindədir.",
  refused_too_poor:
    "Bu alış üçün hələ {missing} AzC lazımdır. Tapşırıqlarla yığa bilərsən: `/quests`.",
  refused_opted_out:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə mağaza bağlıdır. Yenidən qoşulmaq üçün: `/mydata resume`.",
  refused_failed: "Rol verilə bilmədi, xalların tam geri qaytarıldı.",
  added_title: "Məhsul əlavə olundu",
  added_body: "**{name}** · {price} AzC · {role}",
  removed_title: "Məhsul satışdan çıxarıldı",
  removed_body:
    "**{name}** artıq satılmır. Onu əvvəl alanlarda rol qalır.",
  not_added_title: "Məhsul əlavə olunmadı",
  not_removed_title: "Məhsul tapılmadı",
  add_name: "Ad boş ola bilməz.",
  add_full: "Mağazada ən çoxu {max} rol ola bilər. Əvvəlcə birini sil.",
  add_duplicate: "Bu rol artıq mağazada satılır.",
};

const en: Record<keyof typeof az, string> = {
  title: "🛍️ Shop",
  balance: "Your balance: **{balance} AzC**",
  freeze: "🧊 Streak freeze",
  freeze_name: "Streak freeze",
  freeze_body:
    "Protects your streak on a day you can't write. You have {freezes}/{max}. Every {days} days of streak give you one for free, up to {max} in stock.",
  line: "**{name}** · {price} AzC",
  role_body: "The {role} role",
  blocked_already_owned: "You already have it",
  blocked_max_freezes: "You're fully stocked on freezes",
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
  refused_already_owned: "You already have this role.",
  refused_max_freezes:
    "You're fully stocked on freezes. You can buy another once one is used.",
  refused_role_unavailable:
    "The bot can't give out this role right now. Please tell an admin; your points are untouched.",
  refused_too_poor:
    "You need {missing} more AzC for this. You can earn it with quests: `/quests`.",
  refused_opted_out:
    "You turned activity recording off, so the shop is closed. To join in again: `/mydata resume`.",
  refused_failed: "The role could not be given, so you got all your points back.",
  added_title: "Item added",
  added_body: "**{name}** · {price} AzC · {role}",
  removed_title: "Item removed",
  removed_body: "**{name}** is no longer sold. Members who bought it keep the role.",
  not_added_title: "Item not added",
  not_removed_title: "Item not found",
  add_name: "The name can't be empty.",
  add_full: "The shop holds up to {max} roles. Remove one first.",
  add_duplicate: "This role is already in the shop.",
};

export const tShop = createTranslator({ az, en });
