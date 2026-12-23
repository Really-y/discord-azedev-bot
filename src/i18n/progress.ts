import { createTranslator } from "./translate.js";

const az = {
  level_up: "⬆️ **{level}{suffix} səviyyə!**",
  streak_started:
    "🔥 Seriyan başladı: **1 həftə**. Həftədə bir gün yazmaq bəsdir",
  streak_extended: "🔥 Seriya: **{weeks} həftə**",
  streak_restarted: "👋 Yenidən xoş gəldin! Rekordun və səviyyən yerindədir",
  streak_milestone: "🏅 **{weeks} həftəlik seriya!** +{points} AzC",
  quest: "🎯 Tapşırıq tamamlandı: {name} · +{points} AzC",
  all_quests: "🏆 Bugünkü tapşırıqların hamısı tamamlandı · +{points} AzC",
  achievement: "{emoji} Nailiyyət: **{name}** · +{points} AzC",
  celebration_title: "{user} irəliləyir",
};

const en: Record<keyof typeof az, string> = {
  level_up: "⬆️ **Level {level}!**",
  streak_started:
    "🔥 Your streak started: **1 week**. One active day a week is enough",
  streak_extended: "🔥 Streak: **{weeks} weeks**",
  streak_restarted: "👋 Welcome back! Your record and level are still here",
  streak_milestone: "🏅 **{weeks}-week streak!** +{points} AzC",
  quest: "🎯 Quest complete: {name} · +{points} AzC",
  all_quests: "🏆 All of today's quests complete · +{points} AzC",
  achievement: "{emoji} Achievement: **{name}** · +{points} AzC",
  celebration_title: "{user} is making progress",
};

export const tProgress = createTranslator({ az, en });
