import { createTranslator } from "./translate.js";

const az = {
  profile_title: "Profil: {name}",
  level: "Səviyyə {level}",
  level_value: "`{bar}` {current}/{target} XP",
  points: "AzC balansı",
  rank: "Ümumi yer",
  rank_none: "Hələ yoxdur",
  streak: "Seriya",
  streak_value: "🔥 {weeks} həftə",
  coffee: "Qəhvə söhbətləri",
  achievements: "Nailiyyətlər ({earned}/{total})",
  achievements_none: "İlk nailiyyət hələ qabaqdadır",
  share: "Kanalda paylaş",
  nearest: "🎯 Ən yaxın hədəfin",
  nearest_value: "{label}\n`{bar}` {current}/{target}",
  nearest_level: "⬆️ Səviyyə {level}",
  nearest_streak: "🔥 {weeks} həftəlik seriya",
  start_title: "👋 Profilin burada başlayır",
  start_body:
    "Hələ xalın yoxdur, bu normaldır. İlk addım üçün kanalda salam yaz və ya `/quests` ilə bugünkü tapşırıqlarına bax.",
  paused_title: "Fəaliyyətin qeyd olunmur",
  paused_body:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə göstəriləcək məlumat yoxdur. Yenidən qoşulmaq istəsən: `/mydata resume`.",
  other_title: "Göstəriləcək profil yoxdur",
  other_body: "{user} üçün hələ göstəriləcək nəticə yoxdur.",
  earned_title: "🏅 Nailiyyətlər: {name}",
  earned_count: "Qazanılıb: **{earned}/{total}**",
  earned_none:
    "Hələ nailiyyət yoxdur. İlk mesajını yazan kimi birincisini qazanacaqsan.",
  earned_none_other: "Bu üzvün hələ nailiyyəti yoxdur.",
  closest: "🎯 Qazanmağa ən yaxın olduqların",
  closest_line:
    "{emoji} **{name}** · +{points} AzC\n{hint}\n`{bar}` {current}/{target}",
  all_earned: "Bütün nailiyyətləri toplamısan. Əla nəticədir!",
};

const en: Record<keyof typeof az, string> = {
  profile_title: "Profile: {name}",
  level: "Level {level}",
  level_value: "`{bar}` {current}/{target} XP",
  points: "AzC balance",
  rank: "All-time rank",
  rank_none: "Not yet",
  streak: "Streak",
  streak_value: "🔥 {weeks} wk",
  coffee: "Coffee chats",
  achievements: "Achievements ({earned}/{total})",
  achievements_none: "The first one is still ahead",
  share: "Share in channel",
  nearest: "🎯 Your nearest goal",
  nearest_value: "{label}\n`{bar}` {current}/{target}",
  nearest_level: "⬆️ Level {level}",
  nearest_streak: "🔥 {weeks}-week streak",
  start_title: "👋 Your profile starts here",
  start_body:
    "No points yet, and that's fine. For a first step, say hello in a channel or see today's quests with `/quests`.",
  paused_title: "Your activity is not recorded",
  paused_body:
    "You turned activity recording off, so there is nothing to show. To join in again: `/mydata resume`.",
  other_title: "No profile to show",
  other_body: "There is nothing to show for {user} yet.",
  earned_title: "🏅 Achievements: {name}",
  earned_count: "Earned: **{earned}/{total}**",
  earned_none:
    "No achievements yet. You'll earn the first one as soon as you send a message.",
  earned_none_other: "This member has no achievements yet.",
  closest: "🎯 Closest to you",
  closest_line:
    "{emoji} **{name}** · +{points} AzC\n{hint}\n`{bar}` {current}/{target}",
  all_earned: "You've collected every achievement. Great result!",
};

export const tProfile = createTranslator({ az, en });
