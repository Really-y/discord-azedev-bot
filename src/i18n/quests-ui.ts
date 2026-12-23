import { createTranslator } from "./translate.js";

const az = {
  title: "🎯 Bugünkü tapşırıqların",
  line: "{icon} **{name}** · +{points} AzC, +{xp} XP\n`{bar}` {current}/{target}",
  bonus: "🏆 Üçünü də tamamla: əlavə **+{points} AzC, +{xp} XP**",
  bonus_done: "🏆 Bugünkü tapşırıqların hamısı tamamdır. Qalan vaxt sənindir.",
  renews: "Yeni tapşırıqlar gecə 00:00-da gəlir (təxminən {hours} saat sonra)",
  streak_done: "🔥 Seriya: **{days} gün**. Bu gün artıq sayılıb.",
  streak_open: "🔥 Seriya: **{days} gün**. Bu gün bir mesaj onu davam etdirir.",
  streak_none: "🔥 Bu gün bir mesaj yaz, yeni seriyan başlasın.",
  streak_next: "Növbəti mərhələ: {days} gün.",
  freezes: "🧊 Seriya qoruyucusu: {freezes}. Hər biri buraxdığın bir günü avtomatik bağlayır.",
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
  bonus_done: "🏆 All of today's quests are done. The rest of the day is yours.",
  renews: "New quests arrive at midnight, 00:00 (in about {hours} h)",
  streak_done: "🔥 Streak: **{days} d**. Today already counts.",
  streak_open: "🔥 Streak: **{days} d**. One message today keeps it going.",
  streak_none: "🔥 Send a message today to start a new streak.",
  streak_next: "Next milestone: {days} days.",
  freezes:
    "🧊 Streak freezes: {freezes}. Each one covers one missed day automatically.",
  reroll: "🔄 Swap quest {number}",
  rerolled: "Quest swapped.",
  reroll_used: "You've already swapped a quest today. You can again tomorrow.",
  reroll_completed: "You've already completed this quest.",
  reroll_missing: "There is no other option for this quest right now.",
  stale: "Those quests have ended. These are today's.",
};

export const tQuestsUi = createTranslator({ az, en });
