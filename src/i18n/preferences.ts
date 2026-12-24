import { createTranslator } from "./translate.js";

const az = {
  title: "⚙️ Seçimlərin",
  intro: "Bunu yalnız sən görürsən. Düymələrlə istədiyin vaxt dəyişə bilərsən.",
  dm_name: "✉️ Şəxsi mesajla xatırlatma",
  dm_on:
    "**Açıqdır.** 7 gündən çox aktiv olmasan, bot sənə ən çoxu iki qısa mesaj göndərir.",
  dm_off: "**Bağlıdır.** Bot sənə xatırlatma yazmır.",
  coffee_name: "☕ Coffee Roulette",
  coffee_on:
    "**Açıqdır.** Cümə günləri 15-20 dəqiqəlik söhbət üçün sənə təsadüfi həmsöhbət seçilir. Cütlər kanalda elan olunur.",
  coffee_off:
    "**Bağlıdır.** Qoşulsan, cümə günləri 15-20 dəqiqəlik söhbət üçün sənə təsadüfi həmsöhbət seçiləcək. Cütlər kanalda elan olunur.",
  celebrate_name: "🎉 Kanalda təbrik",
  celebrate_on:
    "**Açıqdır.** Yeni rol qazananda və ya kömək etdiyinə görə nailiyyət qazananda kanalda qısa təbrik yazılır, həftənin yekununda da adın çəkilə bilər.",
  celebrate_off:
    "**Bağlıdır.** Bot səni kanalda təbrik etmir və həftənin yekununda adını çəkmir. Liderlər siyahısında yenə görünürsən.",
  insights_name: "🧭 Fəaliyyət icmalı",
  insights_on: "**Razılıq vermisən.** İcmalı yalnız sən görürsən.",
  topics_name: "🙋 Kömək mövzuları",
  topics_on:
    "{topics}\nBu mövzulardan birində sual və ya yeni üzvün təqdimatı bir saat cavabsız qalsa, bot səni həmin kanalda çağıra bilər: gündə ən çoxu bir dəfə. Cavab yazmağa vaxtın olmasa, bot səni daha az çağıracaq.",
  topics_off:
    "Seçilməyib. Bildiyin mövzuları aşağıdan seç: həmin mövzularda sual və ya yeni üzvün təqdimatı bir saat cavabsız qalsa, bot səni çağıra bilər, gündə ən çoxu bir dəfə.",
  topics_placeholder: "Hansı mövzularda kömək edə bilərsən?",
  dm_enable: "Xatırlatmanı aç",
  dm_disable: "Xatırlatmanı bağla",
  coffee_enable: "Coffee Roulette-ə qoşul",
  coffee_disable: "Coffee Roulette-dən çıx",
  celebrate_enable: "Təbrikləri paylaş",
  celebrate_disable: "Təbrikləri paylaşma",
  insights_withdraw: "İcmal razılığını geri götür",
  opted_out:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə burada dəyişiləcək seçim yoxdur. Yenidən qoşulmaq istəsən: `/mydata resume`.",
  dm_stopped:
    "✅ Oldu, daha xatırlatma göndərməyəcəyəm. Fikrini dəyişsən, serverdə `/preferences` yaz.",
};

const en: Record<keyof typeof az, string> = {
  title: "⚙️ Your preferences",
  intro: "Only you can see this. Use the buttons to change it at any time.",
  dm_name: "✉️ Reminders by direct message",
  dm_on:
    "**On.** If you aren't active for more than 7 days, the bot sends you two short messages at most.",
  dm_off: "**Off.** The bot doesn't send you reminders.",
  coffee_name: "☕ Coffee Roulette",
  coffee_on:
    "**On.** On Fridays you get a random partner for a 15-20 minute chat. Pairs are announced in the channel.",
  coffee_off:
    "**Off.** If you join, you get a random partner for a 15-20 minute chat on Fridays. Pairs are announced in the channel.",
  celebrate_name: "🎉 Public celebrations",
  celebrate_on:
    "**On.** A short note appears in the channel when you earn a role or an achievement for helping others, and the weekly recap may mention you.",
  celebrate_off:
    "**Off.** The bot doesn't congratulate you in the channel or name you in the weekly recap. You still appear on the leaderboard.",
  insights_name: "🧭 Activity summary",
  insights_on: "**You gave consent.** Only you can see the summary.",
  topics_name: "🙋 Topics you help with",
  topics_on:
    "{topics}\nWhen a question or a newcomer's introduction on one of these goes unanswered for an hour, the bot may mention you in that channel, once a day at most. If you have no time to answer, it will call you less often.",
  topics_off:
    "None. Pick the topics you know below, and the bot may mention you when a question or a newcomer's introduction on them goes unanswered for an hour, once a day at most.",
  topics_placeholder: "Which topics can you help with?",
  dm_enable: "Turn reminders on",
  dm_disable: "Turn reminders off",
  coffee_enable: "Join Coffee Roulette",
  coffee_disable: "Leave Coffee Roulette",
  celebrate_enable: "Share celebrations",
  celebrate_disable: "Don't share celebrations",
  insights_withdraw: "Withdraw summary consent",
  opted_out:
    "You turned activity recording off, so there is nothing to change here. To join in again: `/mydata resume`.",
  dm_stopped:
    "✅ Done, no more reminders. If you change your mind, use `/preferences` in the server.",
};

export const tPreferences = createTranslator({ az, en });
