import { createTranslator } from "./translate.js";

const az = {
  title: "Nə etmək istəyirsən?",
  intro: "Yaz, cavab ver, kömək et: xal belə yığılır.",
  start: "🌱 Başlamaq",
  start_value: [
    "`/quests` bugünkü 3 kiçik tapşırıq",
    "`/daily view` günün sualı",
    "`/quiz` sənə uyğun iştirak üsulunu tap (6 qısa sual)",
  ].join("\n"),
  join: "💬 Qoşulmaq",
  join_value: [
    "`/thanks` kömək edənə təşəkkür (mesajına cavab olaraq `!təşəkkür` də olar)",
    "🙋 Bildiyin mövzunu seç, cavabsız suallar sənə çatsın: `/preferences`",
    "`/goal` həftənin birgə hədəfi",
    "`/shop view` AzC xallarını xərcləmək",
    "☕ Coffee Roulette qoşulanları hər həftə bir üzvlə tanış edir: `/preferences`",
  ].join("\n"),
  progress: "📈 İrəliləyişim",
  progress_value: [
    "`/profile` səviyyə, seriya və ən yaxın hədəf",
    "`/achievements` nailiyyətlər",
    "`/leaderboard` həftənin liderləri",
    "`/insights` yalnız sənin gördüyün fəaliyyət icmalı (razılığınla)",
  ].join("\n"),
  privacy: "🔒 Məxfilik",
  privacy_value: [
    "`/preferences` xatırlatma, Coffee Roulette, təbrik və kömək seçimlərin",
    "`/mydata` məlumatını yükləmək (export), silmək (delete), fəaliyyətinin qeydini yenidən açmaq (resume)",
    "Bot sənin mesajlarının mətnini saxlamır.",
  ].join("\n"),
  admin: "🛠️ Admin",
  admin_value: [
    "`/ayar` kanallar, rollar, dil, ilkin quraşdırma",
    "`/notify` hamıya elan (əvvəlcə ön baxış)",
    "`/health` icmanın ümumi vəziyyəti",
    "`/daily trigger` günün sualını paylaşmaq və ya dəyişmək",
    "`/shop add`, `/shop remove` mağazadakı rollar",
  ].join("\n"),
};

const en: Record<keyof typeof az, string> = {
  title: "What would you like to do?",
  intro: "Write, reply, help out: that's how points add up.",
  start: "🌱 Get started",
  start_value: [
    "`/quests` three small quests for today",
    "`/daily view` the daily question",
    "`/quiz` find the way of taking part that suits you (6 short questions)",
  ].join("\n"),
  join: "💬 Take part",
  join_value: [
    "`/thanks` thank someone who helped (or reply to their message with `!thanks`)",
    "🙋 Pick topics you know and unanswered questions will reach you: `/preferences`",
    "`/goal` this week's shared goal",
    "`/shop view` spend your AzC points",
    "☕ Coffee Roulette introduces those who join to another member every week: `/preferences`",
  ].join("\n"),
  progress: "📈 My progress",
  progress_value: [
    "`/profile` level, streak and your nearest goal",
    "`/achievements` your achievements",
    "`/leaderboard` this week's board",
    "`/insights` a look at your own activity that only you see (with your consent)",
  ].join("\n"),
  privacy: "🔒 Privacy",
  privacy_value: [
    "`/preferences` choose reminders, Coffee Roulette, celebrations and help topics",
    "`/mydata` download (export), delete, or start recording again (resume)",
    "The bot doesn't store the text of your messages.",
  ].join("\n"),
  admin: "🛠️ Admin",
  admin_value: [
    "`/ayar` channels, roles, language, first setup",
    "`/notify` announce to everyone (with a preview first)",
    "`/health` how the community is doing overall",
    "`/daily trigger` post or replace the daily question",
    "`/shop add`, `/shop remove` roles in the shop",
  ].join("\n"),
};

export const tHelp = createTranslator({ az, en });
