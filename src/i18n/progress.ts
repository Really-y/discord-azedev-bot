import { createTranslator } from "./translate.js";

const az = {
  level_up: "⬆️ **{level}{suffix} səviyyə!**",
  streak_started: "🔥 Yeni seriya başladı: **1 gün**",
  streak_extended: "🔥 Seriya: **{days} gün**",
  streak_saved: "🧊 Qoruyucu seriyanı saxladı: **{days} gün**",
  streak_restarted: "👋 Yenidən xoş gəldin! Seriya **1 gündən** başlayır, rekordun yerindədir",
  streak_milestone: "🏅 **{days} günlük seriya!** +{points} AzC",
  freeze_earned: "🧊 Seriya qoruyucusu qazandın",
  quest: "🎯 Tapşırıq tamamlandı: {name} · +{points} AzC",
  all_quests: "🏆 Bugünkü tapşırıqların hamısı tamamlandı · +{points} AzC",
  achievement: "{emoji} Nailiyyət: **{name}** · +{points} AzC",
  celebration_title: "{user} irəliləyir",
};

const en: Record<keyof typeof az, string> = {
  level_up: "⬆️ **Level {level}!**",
  streak_started: "🔥 New streak started: **1 day**",
  streak_extended: "🔥 Streak: **{days} days**",
  streak_saved: "🧊 A freeze kept your streak alive: **{days} days**",
  streak_restarted: "👋 Welcome back! Your streak starts at **1 day**, and your record still stands",
  streak_milestone: "🏅 **{days}-day streak!** +{points} AzC",
  freeze_earned: "🧊 You earned a streak freeze",
  quest: "🎯 Quest complete: {name} · +{points} AzC",
  all_quests: "🏆 All of today's quests complete · +{points} AzC",
  achievement: "{emoji} Achievement: **{name}** · +{points} AzC",
  celebration_title: "{user} is making progress",
};

export const tProgress = createTranslator({ az, en });
