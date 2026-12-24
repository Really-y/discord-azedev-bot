import { createTranslator } from "./translate.js";

const az = {
  title: "📊 Həftənin sorğusu",
  body: [
    "**{statement}**",
    "1 = heç razı deyiləm · 5 = tam razıyam",
    "Cavab anonimdir, bir düymə bəs edir. Sorğu cümə axşamı saat 12:00-da bağlanır, o vaxta qədər fikrini dəyişə bilərsən.",
  ].join("\n\n"),
  privacy:
    "Cavab adınla saxlanmır. Təkrar səsi tanıyan texniki açar da sorğu bağlananda silinir.",
  voted:
    "Cavabın qeyd olundu: **{score}/5**. Cümə axşamı saat 12:00-a qədər dəyişə bilərsən. Nəticə sorğu bağlanandan sonra görünəcək.",
  closed_vote: "Bu sorğu artıq bağlanıb.",
  closed_title: "📊 Sorğu bağlandı",
  closed_body: "**{statement}**\n\nCavab verənlərə təşəkkürlər.",
  too_few:
    "**{statement}**\n\nCavab verənlərə təşəkkürlər. 5-dən az cavab gəldi. Heç kimin cavabı bilinməsin deyə nəticə göstərilmir.",
  result_title: "📊 Nəticə: {dimension}",
  average: "Orta bal: **{average}** / 5 · cavab sayı: {votes}",
  level:
    "Ümumi bal: **{level}**. Dəqiq rəqəm yalnız ən azı {min} cavab olanda göstərilir ki, kimin necə cavab verdiyi bilinməsin.",
  level_low: "aşağı",
  level_medium: "orta",
  level_high: "yüksək",
  compare_up:
    "Bu sual əvvəl veriləndə orta bal {average} idi, indi ondan yüksəkdir.",
  compare_down:
    "Bu sual əvvəl veriləndə orta bal {average} idi, indi ondan aşağıdır.",
  compare_same:
    "Bu sual əvvəl veriləndə orta bal {average} idi. Fərq kiçikdir, təsadüfi də ola bilər.",

  name_belonging: "mənsubluq hissi",
  name_competence: "başqalarına kömək edə bilmək",
  name_autonomy: "söz sahibi olmaq",
  name_energy: "həvəs",
  name_safety: "rahat sual vermək",
  name_usefulness: "işə yarayan biliklər",

  statement_belonging: "Özümü bu icmanın bir hissəsi sayıram.",
  statement_competence: "Bildiklərim burada kiməsə lazım olur.",
  statement_autonomy: "Burada nədən danışılacağına mən də təsir edə bilirəm.",
  statement_energy: "Burada vaxt keçirmək mənə adətən həvəs verir.",
  statement_safety: "Sadə görünən sualı da burada çəkinmədən verə bilirəm.",
  statement_usefulness: "Son bir ayda burada işimə yarayan bir şey öyrənmişəm.",

  next_daily: "💬 Günün növbəti sualı bu mövzuda olacaq.",
  talk: "Söhbət üçün: {question}",
  follow_belonging:
    "Özünü bu icmanın bir hissəsi kimi ilk dəfə nə vaxt hiss etdin, ya da buna nə mane olur?",
  follow_competence:
    "Hansı mövzuda kiməsə kömək edə bilərsən, amma hələ heç kim soruşmayıb?",
  follow_autonomy: "Burada nəyi başqa cür, öz bildiyin kimi etmək istərdin?",
  follow_energy: "Buradakı hansı söhbət sənə həvəs verir, hansı yorur?",
  follow_safety: "Yazıb sonra sildiyin sual olub? İstəsən, indi paylaş.",
  follow_usefulness: "Bu ay burada nə öyrəndin, ya da nə öyrənmək istərdin?",
};

const en: Record<keyof typeof az, string> = {
  title: "📊 This week's poll",
  body: [
    "**{statement}**",
    "1 = strongly disagree · 5 = strongly agree",
    "One tap, anonymous. It closes on Thursday at 12:00, and you can change your answer until then.",
  ].join("\n\n"),
  privacy:
    "Your answer is not stored with your name. The key to the code that spots repeat votes is erased when the poll closes.",
  voted:
    "Your answer is in: **{score}/5**. You can change it until Thursday 12:00. The result appears after the poll closes.",
  closed_vote: "This poll is already closed.",
  closed_title: "📊 Poll closed",
  closed_body: "**{statement}**\n\nThanks to everyone who answered.",
  too_few:
    "**{statement}**\n\nThanks to everyone who answered. There were fewer than 5 answers, so no result is shown, to keep everyone's answer private.",
  result_title: "📊 Result: {dimension}",
  average: "Average: **{average}** / 5 · answers: {votes}",
  level:
    "Overall score: **{level}**. The exact figure is shown only from {min} answers on, so that nobody's own answer can be worked out.",
  level_low: "low",
  level_medium: "medium",
  level_high: "high",
  compare_up:
    "Last time this question averaged {average}, so it is higher now.",
  compare_down:
    "Last time this question averaged {average}, so it is lower now.",
  compare_same:
    "Last time this question averaged {average}. The difference is small enough to be chance.",

  name_belonging: "belonging",
  name_competence: "being able to help others",
  name_autonomy: "having a say",
  name_energy: "enthusiasm",
  name_safety: "comfort asking questions",
  name_usefulness: "knowledge you can use",

  statement_belonging: "I consider myself part of this community.",
  statement_competence: "What I know is useful to someone here.",
  statement_autonomy: "I can influence what we talk about here.",
  statement_energy: "Spending time here usually leaves me more enthusiastic.",
  statement_safety:
    "I can ask even a simple-looking question here without hesitating.",
  statement_usefulness:
    "In the last month I learned something here that helps my work.",

  next_daily: "💬 The next daily question will be about this.",
  talk: "To discuss: {question}",
  follow_belonging:
    "When did you first feel you fit in here, or what gets in the way?",
  follow_competence:
    "What could you help someone with that nobody has asked about yet?",
  follow_autonomy: "What would you like to do differently here, your own way?",
  follow_energy:
    "Which conversations here give you energy, and which ones drain it?",
  follow_safety:
    "Is there a question you wrote and then deleted? If you like, post it now.",
  follow_usefulness:
    "What is one thing you learned here this month, or would like to learn?",
};

export const tPulse = createTranslator({ az, en });
