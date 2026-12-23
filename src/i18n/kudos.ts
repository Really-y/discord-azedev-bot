import { createTranslator } from "./translate.js";

const az = {
  title: "🙏 Təşəkkür",
  body: "{receiver}, {giver} sənə təşəkkür edir!",
  helped: "🤝 Kömək etdiyin üçün",
  taught: "📚 Yeni bir şey öyrətdiyin üçün",
  inspired: "✨ İlham verdiyin üçün",
  teamwork: "🧩 Komanda işinə görə",
  reward: "+{points} AzC · +{xp} XP",
  refused_title: "Təşəkkür göndərilmədi",
  no_target:
    "Kimə təşəkkür edirsən? `!təşəkkür @üzv` yaz və ya onun mesajına cavab olaraq `!təşəkkür` göndər.",
  self: "Özünə təşəkkür göndərmək olmur. Bu gün sənə kim kömək edib?",
  bot: "Botlar təşəkkür toplamır. Bunu bir insana göndər.",
  not_member: "Bu şəxs hazırda serverdə deyil.",
  same_person:
    "Bu üzvə bu gün artıq təşəkkür etmisən. Gecə 00:00-dan sonra yenidən edə bilərsən.",
  daily_limit:
    "Bugünkü {limit} təşəkkürün hamısını göndərmisən. Limit gecə 00:00-da yenilənir.",
};

const en: Record<keyof typeof az, string> = {
  title: "🙏 Thank you",
  body: "{receiver}, {giver} says thank you!",
  helped: "🤝 For helping out",
  taught: "📚 For teaching something new",
  inspired: "✨ For being an inspiration",
  teamwork: "🧩 For great teamwork",
  reward: "+{points} AzC · +{xp} XP",
  refused_title: "Thanks not sent",
  no_target:
    "Who are you thanking? Write `!thanks @member`, or send `!thanks` as a reply to their message.",
  self: "You can't thank yourself. Who helped you today?",
  bot: "Bots don't collect thanks. Send it to a person instead.",
  not_member: "This person isn't in the server right now.",
  same_person:
    "You've already thanked this member today. You can do it again after midnight (00:00).",
  daily_limit:
    "You've sent all {limit} of today's thanks. The limit resets at midnight (00:00).",
};

export const tKudos = createTranslator({ az, en });
