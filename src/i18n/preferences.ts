import { createTranslator } from "./translate.js";

const az = {
  title: "⚙️ Seçimlərin",
  intro: "Bunu yalnız sən görürsən. Düymələrlə istədiyin vaxt dəyişə bilərsən.",
  dm_name: "✉️ Şəxsi mesajla xatırlatma",
  dm_on:
    "**Açıqdır.** 7 gündən çox yazmasan, bot sənə ən çoxu iki qısa mesaj göndərir.",
  dm_off: "**Bağlıdır.** Bot sənə xatırlatma yazmır.",
  coffee_name: "☕ Coffee Roulette",
  coffee_on:
    "**Açıqdır.** Həftəlik söhbət üçün başqa bir üzvlə cütləşdirilə bilərsən.",
  coffee_off: "**Bağlıdır.** Cütlüklərə daxil edilmirsən.",
  celebrate_name: "🎉 Açıq təbriklər",
  celebrate_on:
    "**Açıqdır.** Yeni səviyyə və nailiyyətlərin kanalda paylaşılır.",
  celebrate_off:
    "**Bağlıdır.** Yeni səviyyə və nailiyyətlərin kanalda paylaşılmır.",
  insights_name: "🧭 Fərdi analiz",
  insights_on: "**İcazə vermisən.** Nəticələri yalnız sən görürsən.",
  dm_enable: "Xatırlatmanı aç",
  dm_disable: "Xatırlatmanı bağla",
  coffee_enable: "Coffee Roulette-ə qoşul",
  coffee_disable: "Coffee Roulette-dən çıx",
  celebrate_enable: "Təbrikləri paylaş",
  celebrate_disable: "Təbrikləri paylaşma",
  insights_withdraw: "Analiz icazəsini geri götür",
  opted_out:
    "Bot sənin haqqında heç nə saxlamır, ona görə burada dəyişiləsi seçim yoxdur. Yenidən qoşulmaq istəsən: `/mydata resume`.",
  dm_stopped:
    "✅ Oldu, daha xatırlatma göndərməyəcəyəm. Fikrini dəyişsən, serverdə `/preferences` yaz.",
};

const en: Record<keyof typeof az, string> = {
  title: "⚙️ Your preferences",
  intro: "Only you can see this. Use the buttons to change it at any time.",
  dm_name: "✉️ Reminders by direct message",
  dm_on:
    "**On.** If you don't write for more than 7 days, the bot sends you two short messages at most.",
  dm_off: "**Off.** The bot doesn't send you reminders.",
  coffee_name: "☕ Coffee Roulette",
  coffee_on: "**On.** You can be paired with another member for a weekly chat.",
  coffee_off: "**Off.** You are left out of the pairings.",
  celebrate_name: "🎉 Public celebrations",
  celebrate_on:
    "**On.** Your new levels and achievements are shared in the channel.",
  celebrate_off:
    "**Off.** Your new levels and achievements are not shared in the channel.",
  insights_name: "🧭 Personal insights",
  insights_on: "**You gave permission.** Only you can see the results.",
  dm_enable: "Turn reminders on",
  dm_disable: "Turn reminders off",
  coffee_enable: "Join Coffee Roulette",
  coffee_disable: "Leave Coffee Roulette",
  celebrate_enable: "Share celebrations",
  celebrate_disable: "Don't share celebrations",
  insights_withdraw: "Withdraw insights permission",
  opted_out:
    "The bot stores nothing about you, so there is nothing to change here. To join in again: `/mydata resume`.",
  dm_stopped:
    "✅ Done, no more reminders. If you change your mind, use `/preferences` in the server.",
};

export const tPreferences = createTranslator({ az, en });
