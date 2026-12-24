import { createTranslator } from "./translate.js";

const az = {
  export_title: "📦 Sənin məlumatların",
  export_body:
    "Botun sənin haqqında saxladığı hər şey bu fayldadır. Anonim həftəlik sorğu cavabları kimə aid olduğu bilinmədiyi üçün burada yoxdur.",
  export_empty: "Bot sənin haqqında heç nə saxlamır.",
  confirm_title: "Bütün məlumatların silinsin?",
  confirm_body: [
    "**Birdəfəlik silinəcək:** səviyyən, XP, AzC xalların, seriyan, nailiyyətlərin, günün sualına cavabların, alışların, cavab gözləyən mesajlarının linkləri, Coffee Roulette tarixçən, fəaliyyət sayğacların, tapşırıqların, `/quiz` nəticən və `/preferences` seçimlərin. Bunları sonradan bərpa etmək mümkün deyil.",
    "**Bundan sonra:** bot sənin haqqında heç nə qeyd etməyəcək. Yalnız Discord ID-n və “qeyd aparılmasın” işarəsi qalacaq ki, səni təsadüfən yenidən qeydə almasın.",
    "**Silinməyəcək:** Discord-dakı mesajların və rolların, həmçinin kimə aid olduğu bilinməyən anonim sorğu cavabları.",
    "Fikrini dəyişsən, `/mydata resume` ilə qayıda bilərsən, amma sıfırdan başlayacaqsan.",
    "Əvvəlcə surətini götürmək istəyirsən? `/mydata export`",
    "Bunu etmədən serverdən çıxsan, məlumatların 180 gündən sonra özü silinəcək.",
  ].join("\n\n"),
  confirm_button: "Hamısını sil",
  cancel_button: "Ləğv et",
  cancelled: "Ləğv edildi. Heç nə silinmədi.",
  deleted_title: "Məlumatların silindi",
  deleted_body:
    "Bot artıq sənin haqqında qeyd aparmır. Qayıtmaq istəsən: `/mydata resume`.",
  already_deleted:
    "Məlumatların artıq silinib və bot qeyd aparmır. Qayıtmaq istəsən: `/mydata resume`.",
  resumed_title: "Yenidən qoşuldun",
  resumed_body:
    "Bundan sonra fəaliyyətin yenidən sayılır. Seçimlərinə `/preferences` ilə baxa bilərsən.",
  resume_not_needed: "Fəaliyyətin onsuz da qeyd olunur, heç nə dəyişmədi.",
};

const en: Record<keyof typeof az, string> = {
  export_title: "📦 Your data",
  export_body:
    "This file has everything the bot stores about you. Anonymous weekly poll answers are not included, because nobody can tell whose they are.",
  export_empty: "The bot stores nothing about you.",
  confirm_title: "Delete all your data?",
  confirm_body: [
    "**Gone for good:** your level, XP, AzC points, streak, achievements, daily question answers, purchases, links to your unanswered messages, Coffee Roulette history, activity counters, quests, `/quiz` result and `/preferences` choices. They cannot be restored later.",
    "**From then on:** the bot records nothing about you. Only your Discord ID and a “do not record” mark stay, so it doesn't pick you up again by accident.",
    "**Not deleted:** your messages and roles in Discord, and anonymous poll answers that can't be traced to anyone.",
    "If you change your mind, `/mydata resume` brings you back, but you start from zero.",
    "Want a copy first? `/mydata export`",
    "If you leave the server without doing this, your data is deleted by itself after 180 days.",
  ].join("\n\n"),
  confirm_button: "Delete everything",
  cancel_button: "Cancel",
  cancelled: "Cancelled. Nothing was deleted.",
  deleted_title: "Your data is deleted",
  deleted_body:
    "The bot no longer records anything about you. To come back: `/mydata resume`.",
  already_deleted:
    "Your data is already deleted and the bot records nothing. To come back: `/mydata resume`.",
  resumed_title: "You're back in",
  resumed_body:
    "Your activity counts again from now on. See your choices with `/preferences`.",
  resume_not_needed: "Recording is already on for you, so nothing changed.",
};

export const tMyData = createTranslator({ az, en });
