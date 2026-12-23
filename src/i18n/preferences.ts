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
    "**Açıqdır.** Cümə günləri 15-20 dəqiqəlik söhbət üçün sənə təsadüfi həmsöhbət seçilir. Cütlər kanalda elan olunur.",
  coffee_off:
    "**Bağlıdır.** Qoşulsan, cümə günləri 15-20 dəqiqəlik söhbət üçün sənə təsadüfi həmsöhbət seçiləcək. Cütlər kanalda elan olunur.",
  celebrate_name: "🎉 Açıq təbriklər",
  celebrate_on:
    "**Açıqdır.** Yeni səviyyə, nailiyyət və seriya mərhələlərin kanalda paylaşılır.",
  celebrate_off:
    "**Bağlıdır.** Yeni səviyyə, nailiyyət və seriya mərhələlərin kanalda paylaşılmır.",
  insights_name: "🧭 Fəaliyyət icmalı",
  insights_on: "**Razılıq vermisən.** İcmalı yalnız sən görürsən.",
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
    "**On.** If you don't write for more than 7 days, the bot sends you two short messages at most.",
  dm_off: "**Off.** The bot doesn't send you reminders.",
  coffee_name: "☕ Coffee Roulette",
  coffee_on:
    "**On.** On Fridays you get a random partner for a 15-20 minute chat. Pairs are announced in the channel.",
  coffee_off:
    "**Off.** If you join, you get a random partner for a 15-20 minute chat on Fridays. Pairs are announced in the channel.",
  celebrate_name: "🎉 Public celebrations",
  celebrate_on:
    "**On.** Your new levels, achievements and streak milestones are shared in the channel.",
  celebrate_off:
    "**Off.** Your new levels, achievements and streak milestones are not shared in the channel.",
  insights_name: "🧭 Activity summary",
  insights_on: "**You gave consent.** Only you can see the summary.",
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
