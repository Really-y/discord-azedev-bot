import { createTranslator } from "./translate.js";

const az = {
  title: "🎯 Həftənin birgə hədəfi",
  replies:
    "Bu həftə birlikdə bir-birimizin mesajlarına **{target}** dəfə cavab yazaq (reply).",
  dailyAnswers: "Bu həftə günün suallarına birlikdə **{target}** cavab verək.",
  newcomerReplies:
    "Bu həftə yeni üzvlərin mesajlarına birlikdə **{target}** dəfə cavab yazaq.",
  progress: "`{bar}` **{total}/{target}** · töhfə verən: {contributors}",
  reward:
    "Hədəfə çatanda bu həftə töhfə verən hər kəs eyni mükafatı alır: **+{points} AzC, +{xp} XP**.",
  reached:
    "✅ Hədəfə çatdıq! Bu həftə töhfə verən hər kəsə **+{points} AzC, +{xp} XP**.",
  footer: "Bazar gününün sonuna qədər açıqdır · öz töhfən üçün /goal",
  celebration_title: "🎉 Birlikdə bacardıq!",
  celebration:
    "Həftənin hədəfi tamamdır: **{total}/{target}**. Töhfə verən üzv sayı: **{contributors}**.\nHər birinə **+{points} AzC, +{xp} XP**. Təşəkkürlər!",
  celebration_late:
    "Keçən həftənin hədəfinə çatmışıq: **{total}/{target}**. Töhfə verən üzv sayı: **{contributors}**.\nHər birinə **+{points} AzC, +{xp} XP**. Təşəkkürlər!",
  yours: "Sənin töhfən",
  yours_value: "**{amount}**. Hər biri nəticəyə əlavə olunub.",
  yours_none:
    "Hələ yoxdur. Hədəfə çatsaq, mükafat üçün bir dəfə qoşulmağın bəs edir.",
  yours_none_done:
    "Hələ yoxdur. Həftə bitənə qədər bir dəfə qoşulsan, mükafatı sən də alacaqsan.",
  none_title: "Bu həftə birgə hədəf yoxdur",
  none_body:
    "Yeni hədəf həftənin əvvəlində açılır. O vaxta qədər bugünkü tapşırıqlarına baxa bilərsən: `/quests`.",
  none_channel:
    "Birgə hədəflər bu serverdə hələ açılmayıb. Bugünkü tapşırıqlarına baxa bilərsən: `/quests`.",
};

const en: Record<keyof typeof az, string> = {
  title: "🎯 This week's shared goal",
  replies:
    "Let's reply to each other's messages **{target}** times together this week.",
  dailyAnswers:
    "Let's give **{target}** answers to the daily questions together this week.",
  newcomerReplies:
    "Let's reply to new members **{target}** times together this week.",
  progress: "`{bar}` **{total}/{target}** · contributors: {contributors}",
  reward:
    "When we get there, everyone who contributed this week gets the same reward: **+{points} AzC, +{xp} XP**.",
  reached:
    "✅ We made it! Everyone who contributes this week gets **+{points} AzC, +{xp} XP**.",
  footer: "Open until the end of Sunday · see your own part with /goal",
  celebration_title: "🎉 We did it together!",
  celebration:
    "This week's goal is complete: **{total}/{target}**. Members who contributed: **{contributors}**.\n**+{points} AzC, +{xp} XP** for each of them. Thank you!",
  celebration_late:
    "We reached last week's goal: **{total}/{target}**. Members who contributed: **{contributors}**.\n**+{points} AzC, +{xp} XP** for each of them. Thank you!",
  yours: "Your contribution",
  yours_value: "**{amount}**. Every one of them counted.",
  yours_none:
    "None yet. If we reach the goal, joining in once is enough for the reward.",
  yours_none_done:
    "None yet. Join in once before the week ends and the reward is yours too.",
  none_title: "No shared goal this week",
  none_body:
    "A new goal opens at the start of the week. Until then, see today's quests: `/quests`.",
  none_channel:
    "Shared goals are not set up on this server yet. You can see today's quests: `/quests`.",
};

export const tGoal = createTranslator({ az, en });
