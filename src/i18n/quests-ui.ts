import { createTranslator } from "./translate.js";

const az = {
  title: "🎯 Bugünkü tapşırıqların",
  line: "{icon} **{name}** · +{points} AzC, +{xp} XP\n`{bar}` {current}/{target}",
  bonus: "🏆 Üçünü də tamamla: əlavə **+{points} AzC, +{xp} XP**",
  bonus_done: "🏆 Bugünkü tapşırıqların hamısı tamamdır. Qalan vaxt sənindir.",
  renews: "Yeni tapşırıqlar gecə 00:00-da gəlir (təxminən {hours} saat sonra)",
  waiting: "💬 **Cavab gözləyən mesajlar**",
  waiting_line: "<#{channel}> · [mesaja bax]({url}) · {when}",
  waiting_newcomer: "🌱 yeni üzvdən",
  waiting_topic: "sənin mövzun: {topic}",
  offer_help:
    "-# Köməyinə görə sənə təşəkkür ediblər. `/preferences` ilə mövzularını seçsən, cavabsız qalan uyğun suallarda bot səni çağırar.",
  streak_done: "🔥 Seriya: **{weeks} həftə**. Bu həftə artıq sayılıb.",
  streak_open:
    "🔥 Seriya: **{weeks} həftə**. Bu həftə bir mesaj və ya reaksiya onu artırır.",
  streak_spare: "Arada tək bir həftə buraxmaq seriyanı pozmur.",
  streak_none:
    "🔥 Bu həftə bir mesaj yaz və ya bir reaksiya ver, seriyan başlasın.",
  streak_next: "Növbəti mərhələ: {weeks} həftə.",
  reroll: "🔄 Dəyiş: tapşırıq {number}",
  rerolled: "Tapşırıq dəyişdirildi.",
  reroll_used: "Bu gün bir tapşırığı artıq dəyişmisən. Sabah yenə mümkündür.",
  reroll_completed: "Bu tapşırığı artıq tamamlamısan.",
  reroll_missing: "Bu tapşırıq üçün hazırda başqa variant yoxdur.",
  stale: "Köhnə tapşırıqların vaxtı bitib. Bunlar bugünküdür.",
};

const en: Record<keyof typeof az, string> = {
  title: "🎯 Your quests today",
  line: "{icon} **{name}** · +{points} AzC, +{xp} XP\n`{bar}` {current}/{target}",
  bonus: "🏆 Finish all three for an extra **+{points} AzC, +{xp} XP**",
  bonus_done:
    "🏆 All of today's quests are done. The rest of the day is yours.",
  renews: "New quests arrive at midnight, 00:00 (in about {hours} h)",
  waiting: "💬 **Messages waiting for an answer**",
  waiting_line: "<#{channel}> · [see the message]({url}) · {when}",
  waiting_newcomer: "🌱 from a new member",
  waiting_topic: "your topic: {topic}",
  offer_help:
    "-# People have thanked you for helping. Choose your topics in `/preferences` and the bot will call you when a matching question stays unanswered.",
  streak_done: "🔥 Streak: **{weeks} wk**. This week already counts.",
  streak_open:
    "🔥 Streak: **{weeks} wk**. One message or reaction this week adds to it.",
  streak_spare: "Skipping a single week in between does not break it.",
  streak_none:
    "🔥 Send a message or add a reaction this week to start a streak.",
  streak_next: "Next milestone: {weeks} weeks.",
  reroll: "🔄 Swap quest {number}",
  rerolled: "Quest swapped.",
  reroll_used: "You've already swapped a quest today. You can again tomorrow.",
  reroll_completed: "You've already completed this quest.",
  reroll_missing: "There is no other option for this quest right now.",
  stale: "Those quests have ended. These are today's.",
};

export const tQuestsUi = createTranslator({ az, en });
