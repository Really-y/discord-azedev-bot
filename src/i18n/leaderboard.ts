import { createTranslator } from "./translate.js";

const az = {
  title_week_points: "🏆 Həftənin xalları",
  title_all_points: "🏆 Bütün dövrün xalları",
  title_week_helpers: "🤝 Həftə ərzində ən çox kömək edənlər",
  title_all_helpers: "🤝 Bütün dövrdə ən çox kömək edənlər",
  title_streak: "🔥 Davam edən seriyalar",
  score_points: "{score} AzC",
  score_helpers: "{score} kömək xalı",
  score_streak: "{score} həftə",
  empty_week:
    "Yeni həftə hamı üçün sıfırdan başlayır. Birinci yer hələ boşdur.",
  empty_all: "Siyahı hələ boşdur. İlk addımı sən ata bilərsən.",
  you: "{user}, sənin yerin: **#{rank}** ({score}).",
  you_gap: "Bir pillə yuxarı qalxmağa {gap} qalıb.",
  you_first: "Hazırda birinci yerdəsən.",
  you_unranked_points:
    "{user}, siyahıya düşmək üçün bir tapşırıq bəs edir: `/quests`.",
  you_unranked_helpers:
    "{user}, yeni üzvə cavab yazanda və ya təşəkkür alanda siyahıya düşürsən.",
  you_unranked_streak: "{user}, bu həftə bir mesaj yaz, seriyan başlasın.",
  note_week: "Hər bazar ertəsi sıfırlanır",
  note_all: "Xal xərcləmək yerini aşağı salmır",
  note_helpers: "Alınan təşəkkür: 1, yeni üzvə cavab: 2 kömək xalı",
  page: "Səhifə {page}/{pages}",
  previous: "◀ Əvvəlki",
  next: "Növbəti ▶",
  share: "Kanalda paylaş",
  recap_title: "🎉 Həftənin yekunu",
  recap_intro:
    "Bu həftə serverdə **{active} üzv** aktiv olub. Hər birinizə təşəkkürlər!",
  recap_question: "💬 Ən çox cavab alan sual",
  recap_question_value: "[{text}]({url}) · {answers} cavab",
  recap_open: "🙋 Hələ cavab gözləyir",
  recap_open_hint: "Birini bilirsənsə, bir cümlə yaz.",
  recap_helpers: "🤝 Ən çox kömək edənlər",
  recap_improved: "🚀 Ən böyük irəliləyiş",
  recap_improved_value:
    "{user} keçən həftəki nəticəsini ən çox artıran üzv oldu.",
  recap_together: "💬 Birlikdə",
  recap_thanks: "🙏 Edilən təşəkkür: **{count}**",
  recap_answers: "💡 Günün suallarına cavab: **{count}**",
  recap_newcomers: "👋 İlk mesajını yazan yeni üzv: **{count}**",
  recap_goal: "🎯 Həftənin birgə hədəfi",
  recap_goal_done: "Hədəfə çatdıq: **{total}/{target}** ✅",
  recap_goal_open:
    "`{bar}` **{total}/{target}**. Hədəf gecə 00:00-a qədər açıqdır.",
  recap_footer:
    "Sabah yeni həftədir: həftəlik siyahı hamı üçün sıfırdan başlayır",
};

const en: Record<keyof typeof az, string> = {
  title_week_points: "🏆 This week's points",
  title_all_points: "🏆 All-time points",
  title_week_helpers: "🤝 This week's helpers",
  title_all_helpers: "🤝 All-time helpers",
  title_streak: "🔥 Current streaks",
  score_points: "{score} AzC",
  score_helpers: "helper score {score}",
  score_streak: "{score} wk",
  empty_week:
    "A new week starts from zero for everyone. First place is still open.",
  empty_all: "The board is still empty. You could be the first.",
  you: "{user}, your place: **#{rank}** ({score}).",
  you_gap: "Needed to move up one place: {gap}.",
  you_first: "You're in first place right now.",
  you_unranked_points:
    "{user}, a single quest puts you on the board: `/quests`.",
  you_unranked_helpers:
    "{user}, replying to a new member or being thanked puts you on the board.",
  you_unranked_streak: "{user}, send a message this week to start your streak.",
  note_week: "Resets every Monday",
  note_all: "Spending points doesn't lower your place",
  note_helpers: "A thanks received counts 1, a reply to a new member 2",
  page: "Page {page}/{pages}",
  previous: "◀ Previous",
  next: "Next ▶",
  share: "Share in channel",
  recap_title: "🎉 The week in review",
  recap_intro:
    "**{active} members** were active this week. Thank you, every one of you!",
  recap_question: "💬 Most answered question",
  recap_question_value: "[{text}]({url}) · {answers} answers",
  recap_open: "🙋 Still waiting for an answer",
  recap_open_hint: "If you know one of them, write a sentence.",
  recap_helpers: "🤝 Most helpful",
  recap_improved: "🚀 Biggest step forward",
  recap_improved_value: "{user} improved most on their own previous week.",
  recap_together: "💬 Together",
  recap_thanks: "🙏 Thanks given: **{count}**",
  recap_answers: "💡 Daily question answers: **{count}**",
  recap_newcomers: "👋 New members who wrote their first message: **{count}**",
  recap_goal: "🎯 This week's shared goal",
  recap_goal_done: "We reached it: **{total}/{target}** ✅",
  recap_goal_open:
    "`{bar}` **{total}/{target}**. The goal is open until midnight (00:00).",
  recap_footer:
    "A new week starts tomorrow, and the weekly board starts from zero for everyone",
};

export const tLeaderboard = createTranslator({ az, en });
