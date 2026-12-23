import { createTranslator } from "./translate.js";

const az = {
  denied: "Bu əmr yalnız bot adminləri üçündür.",
  title: "🩺 İcmanın vəziyyəti",
  empty_title: "🩺 Hələ məlumat yoxdur",
  empty_body: [
    "Hesabat ilk tam gündən sonra dolmağa başlayır. Bot yalnız yeniləmədən sonrakı fəaliyyəti sayır.",
    "Bu vaxt üçün üç iş:",
    "1. `/ayar view` ilə kanalların və rolların təyin olunduğunu yoxla.",
    "2. Yeni üzvlərin ilk mesajına cavab verəcək 2-3 nəfərlə razılaş.",
    "3. Günün sualına ilk cavabı özün yaz ki, başqalarına başlamaq asan olsun.",
  ].join("\n"),
  period: "Bütün göstəricilər dünən daxil olmaqla tam günləri əhatə edir.",
  early_note:
    "⏳ Cəmi {days} tam günlük məlumat var. Müqayisələr və üzv qrupları {needed} gündən sonra göstərilir, hələ görünməmələri azalma demək deyil.",
  partial_note:
    "⏳ {days} günlük məlumat var. Üzv qrupları 28 günə görə hesablanır, ona görə əsas və müntəzəm üzvlər hələ az görünə bilər.",
  footer:
    "Yalnız ümumi rəqəmlər. 5 nəfərdən kiçik qruplar gizlədilir. Fəaliyyətinin qeydini dayandıranlar daxil deyil, serverdən çıxanlar yalnız yeni üzv göstəricilərində sayılır.",

  few_count: "<5",
  few: "məlumat azdır (<5 nəfər)",
  early: "hələ tezdir",
  minutes: "{value} dəq",
  hours: "{value} saat",

  activity_title: "Fəaliyyət (son 7 gün)",
  weekly_active: "Aktiv üzv: **{value}**",
  weekly_change: "Əvvəlki həftəyə görə: **{value}**",
  stickiness: "Onların bir gündə orta hesabla gələn hissəsi: **{value}**",

  lifecycle_title: "Üzv qrupları (son 28 gün)",
  stage_new: "🌱 yeni (son 14 gündə qoşulan): **{value}**",
  stage_core: "🔥 əsas (12+ aktiv gün): **{value}**",
  stage_regular: "🙂 müntəzəm (4–11 gün): **{value}**",
  stage_occasional: "👋 arabir (1–3 gün): **{value}**",
  stage_cooling: "🍂 uzaqlaşan (əvvəl gəlirdi, son 14 gündə yoxdur): **{value}**",
  stage_dormant: "💤 28 gündür görünməyən: **{value}**",

  newcomers_title: "Yeni üzvlər (son 30 gündə qoşulanlar)",
  activation: "İlk mesajını yazan: **{value}**",
  first_reply_rate: "İlk mesajına cavab alan: **{value}**",
  first_reply_time: "İlk cavaba qədər vaxt (median): **{value}**",
  retention: "Yazanlardan 7–14-cü gündə qayıdan (15–42 gün əvvəl qoşulanlar): **{value}**",

  participation_title: "İştirak",
  concentration: "Ən aktiv {people} nəfərin mesaj payı (28 gün): **{value}**",
  concentration_few: "Ən aktivlərin mesaj payı: 25 aktiv üzvdən sonra göstərilir",
  helping: "Bir aktiv üzvə düşən təşəkkür (7 gün): **{value}**",
  daily_participation: "Günün sualına cavab verən (7 gün): **{value}**",

  hours_title: "Saatlar (son 28 gün, icmanın saat qurşağı)",
  best_window: "Paylaşım üçün ən canlı vaxt: **{from}–{to}**",
  hours_few: "Saatlar üzrə mənzərə üçün hələ mesaj azdır.",

  pulse_title: "Son həftəlik sorğu",
  pulse_value: "{dimension}: **{average}** / 5 · cavab sayı: {votes}",
  pulse_few: "{dimension}: 5-dən az cavab gəldiyi üçün göstərilmir",
  pulse_none: "Hələ bağlanmış sorğu yoxdur. Sorğu `/ayar channel` ilə təyin olunan icma kanalında çıxır.",

  recs_title: "🧭 Bu həftə nə etmək olar",
  recs_none:
    "Hazırkı məlumata görə heç bir göstərici diqqət həddini keçməyib. İşləyəni davam etdir.",
  why: "**Niyə vacibdir:** {text}",
  action: "**Nə etməli:** {text}",

  rec_first_reply_rate: "Yeni üzvlərin yalnız {value}-i ilk mesajına cavab alır",
  why_first_reply_rate:
    "İlk mesajına cavab alan yeni üzv daha tez-tez yenidən yazır.",
  do_first_reply_rate:
    "`/ayar role` ilə qarşılayanlar rolunu təyin et və onu 2-3 nəfərə ver. Cavabda bir sual olsun: “Nə üzərində işləyirsən?”",
  rec_first_reply_time: "Yeni üzv ilk cavabı adətən {value} gözləyir",
  why_first_reply_time:
    "Cavab gec gələndə yeni üzv çox vaxt artıq serveri bağlamış olur.",
  do_first_reply_time:
    "Qarşılayanlar günü bölüşsün: biri gündüz, biri axşam baxsın. Ən vacib vaxt yuxarıda göstərilən canlı saatlardır.",
  rec_activation: "Qoşulanların yalnız {value}-i ilk mesajını yazıb",
  why_activation:
    "Nə yazacağını bilməyən adam susur. Konkret və kiçik sual ilk addımı asanlaşdırır.",
  do_activation:
    "Yeni üzvlər kanalında bir cümləlik tanışlıq nümunəsi saxla: “Mən …, indi … üzərində işləyirəm”. Özün də belə yaz.",
  rec_retention: "Yazan yeni üzvlərin {value}-i ikinci həftədə qayıdır",
  why_retention:
    "İkinci həftədə qayıtmaq üçün adama serverdə tanış ad və ya yarımçıq söhbət lazımdır.",
  do_retention:
    "Kanalda hamını Coffee Roulette-ə dəvət et və yeni üzvlərin əvvəlki mövzusuna qayıt: “O məsələ necə oldu?”",
  rec_weekly_drop: "Həftəlik aktiv üzv sayı dəyişib: {value}",
  why_weekly_drop:
    "Bir həftəlik azalma bayram və ya imtahanla bağlı ola bilər. İki həftə dalbadal təkrarlanırsa, səbəb axtarmağa dəyər.",
  do_weekly_drop:
    "Ən canlı vaxtda bir saatlıq ortaq fəaliyyət elan et: kod baxışı, demo və ya sual saatı. Həftənin birgə hədəfini də kanalda yada sal (`/goal`).",
  rec_pulse_low: "Son sorğunun orta balı: {value} / 5",
  why_pulse_low:
    "Bu, üzvlərin öz cavabıdır. Fəaliyyət rəqəmləri bunun səbəbini göstərə bilməz.",
  do_pulse_low:
    "Nəticənin altında açıq soruş: “Nə dəyişsə, bir bal yuxarı seçərdin?” Gələn cavablardan birini bu həftə tətbiq et və bunu elan et.",
  rec_concentration: "Mesajların {value}-i ən aktiv kiçik qrupdan gəlir",
  why_concentration:
    "Bir neçə nəfər ara verəndə kanallar susur, qalanları isə söhbətə qoşulmağa yer tapmır.",
  do_concentration:
    "Ən aktivlərdən xahiş et ki, cavabı dərhal verməsinlər, əvvəl “başqa kim bunu sınayıb?” deyə soruşsunlar. Hamıya `/quiz` təklif et ki, öz iştirak üsulunu tapsın.",
  rec_cooling: "Aktiv olmuş üzvlərin {value}-i son iki həftədə görünmür",
  why_cooling:
    "Uzaqlaşan üzv icmanı artıq tanıyır, ona görə qayıtması yeni üzvün öyrəşməsindən asandır.",
  do_cooling:
    "Şəxsi mesaj yazma. Kanalda hamıya açıq soruş: “Burada hansı mövzu sizə çatmır?” və ən çox səs yığanı başlat.",
  rec_daily_question: "Aktiv üzvlərin {value}-i günün sualına cavab verir",
  why_daily_question:
    "Günün sualı ən kiçik iştirak addımıdır. İlk iki-üç cavab görünəndə qalanları daha rahat yazır.",
  do_daily_question:
    "İlk cavabı özün yaz və gələn hər cavaba bir reaksiya ver. Hələ heç kim yazmayıbsa, `/daily trigger` ilə sualı dəyişə bilərsən.",
  rec_stickiness: "Həftəlik aktiv üzvlərin bir gündə orta hesabla yalnız {value}-i gəlir",
  why_stickiness:
    "Üzvlər gəlir, amma növbəti dəfə nə vaxt qayıtmalı olduqlarını bilmirlər.",
  do_stickiness:
    "Sabit bir ritual qur: məsələn, hər çərşənbə “nə üzərində işləyirsən?” mövzusu. Eyni gün, eyni saat.",
  rec_helping: "Bir aktiv üzvə həftədə {value} təşəkkür düşür",
  why_helping:
    "Kömək edən adam bunun fayda verdiyini görəndə yenə kömək etməyə meylli olur.",
  do_helping:
    "Həll olunan sualların altında özün `/thanks` yaz və səbəbini bir cümlə ilə əlavə et. Başqaları nümunəni görəcək.",
};

const en: Record<keyof typeof az, string> = {
  denied: "Only bot admins can use this command.",
  title: "🩺 Community health",
  empty_title: "🩺 No data yet",
  empty_body: [
    "The report starts to fill after the first full day. The bot only counts activity since the update.",
    "Three things to do in the meantime:",
    "1. Check with `/ayar view` that channels and roles are set.",
    "2. Agree with 2-3 people who will reply to newcomers' first messages.",
    "3. Write the first answer to the daily question yourself, so it is easier for others to start.",
  ].join("\n"),
  period: "All figures cover complete days, ending yesterday.",
  early_note:
    "⏳ There are only {days} complete days of data. Comparisons and member groups appear after {needed} days; until then, their absence does not mean a drop.",
  partial_note:
    "⏳ There are {days} days of data. Member groups are based on 28 days, so core and regular members may still look few.",
  footer:
    "Totals only. Groups under 5 people are hidden. Members who turned recording off are not included; those who left count only in the newcomer figures.",

  few_count: "<5",
  few: "not enough data (<5 people)",
  early: "too early",
  minutes: "{value} min",
  hours: "{value} h",

  activity_title: "Activity (last 7 days)",
  weekly_active: "Active members: **{value}**",
  weekly_change: "Compared with the week before: **{value}**",
  stickiness: "Of those, here on an average day: **{value}**",

  lifecycle_title: "Member groups (last 28 days)",
  stage_new: "🌱 new (joined in the last 14 days): **{value}**",
  stage_core: "🔥 core (12+ active days): **{value}**",
  stage_regular: "🙂 regular (4–11 days): **{value}**",
  stage_occasional: "👋 occasional (1–3 days): **{value}**",
  stage_cooling: "🍂 cooling (came before, not in the last 14 days): **{value}**",
  stage_dormant: "💤 not seen for 28 days: **{value}**",

  newcomers_title: "Newcomers (joined in the last 30 days)",
  activation: "Wrote a first message: **{value}**",
  first_reply_rate: "Got a reply to their first message: **{value}**",
  first_reply_time: "Time to the first reply (median): **{value}**",
  retention: "Of those who wrote, back on days 7–14 (joined 15–42 days ago): **{value}**",

  participation_title: "Participation",
  concentration: "Share of messages from the {people} most active (28 days): **{value}**",
  concentration_few: "Share of messages from the most active: shown from 25 active members",
  helping: "Thanks per active member (7 days): **{value}**",
  daily_participation: "Answered a daily question (7 days): **{value}**",

  hours_title: "Hours (last 28 days, community time)",
  best_window: "Liveliest time to post: **{from}–{to}**",
  hours_few: "Not enough messages yet to show a pattern by hour.",

  pulse_title: "Last weekly poll",
  pulse_value: "{dimension}: **{average}** / 5 · answers: {votes}",
  pulse_few: "{dimension}: hidden, because there were fewer than 5 answers",
  pulse_none: "No poll has closed yet. It is posted in the community channel set with `/ayar channel`.",

  recs_title: "🧭 What to do this week",
  recs_none:
    "On the current data, no figure has crossed its attention threshold. Keep doing what works.",
  why: "**Why it matters:** {text}",
  action: "**What to do:** {text}",

  rec_first_reply_rate: "Only {value} of newcomers get a reply to their first message",
  why_first_reply_rate:
    "Newcomers whose first message gets a reply write again more often.",
  do_first_reply_rate:
    "Set the greeter role with `/ayar role` and give it to 2-3 people. Each reply should include a question: “What are you working on?”",
  rec_first_reply_time: "A newcomer typically waits {value} for the first reply",
  why_first_reply_time:
    "When the reply comes late, the newcomer has often already closed the server.",
  do_first_reply_time:
    "Let greeters split the day: one in the daytime, one in the evening. The liveliest hours shown above matter most.",
  rec_activation: "Only {value} of people who joined wrote a first message",
  why_activation:
    "People who don't know what to write stay silent. A small, concrete question makes the first step easier.",
  do_activation:
    "Keep a one-sentence sample introduction in the newcomer channel: “I'm …, currently working on …”. Write yours like that too.",
  rec_retention: "{value} of newcomers who wrote come back in their second week",
  why_retention:
    "To come back in week two, people need a familiar name or an unfinished conversation.",
  do_retention:
    "Invite everyone to Coffee Roulette in the channel, and return to newcomers' earlier topics: “How did that turn out?”",
  rec_weekly_drop: "Weekly active members changed by {value}",
  why_weekly_drop:
    "One weaker week can be a holiday or exams. If it repeats for two weeks, it is worth looking for the reason.",
  do_weekly_drop:
    "Announce a one-hour shared activity at the liveliest time: code review, demo or a question hour. Remind people of the weekly shared goal in the channel too (`/goal`).",
  rec_pulse_low: "The last poll averaged {value} / 5",
  why_pulse_low:
    "This is what members said themselves. Activity numbers cannot show the reason.",
  do_pulse_low:
    "Ask openly under the result: “What would have to change for you to answer one point higher?” Act on one of the replies this week and say so publicly.",
  rec_concentration: "{value} of messages come from a small, most active group",
  why_concentration:
    "When a few people take a break the channels go quiet, and others find no room to join in.",
  do_concentration:
    "Ask the most active members to hold back their answer and first ask “who else has tried this?”. Suggest `/quiz` to everyone so they can find their own way to take part.",
  rec_cooling: "{value} of members who were active have not been here for two weeks",
  why_cooling:
    "A cooling member already knows the community, so coming back is easier than settling in as a newcomer.",
  do_cooling:
    "Don't message people individually. Ask everyone in the channel: “Which topic do you miss here?” and start the one with the most votes.",
  rec_daily_question: "{value} of active members answer the daily question",
  why_daily_question:
    "The daily question is the smallest way to take part. Once two or three answers are visible, others write more easily.",
  do_daily_question:
    "Write the first answer yourself and react to each one that comes in. If nobody has answered yet, you can replace the question with `/daily trigger`.",
  rec_stickiness: "Only {value} of weekly active members are here on an average day",
  why_stickiness: "People come, but don't know when to come back next.",
  do_stickiness:
    "Set up one fixed ritual, such as a “what are you working on?” thread every Wednesday. Same day, same time.",
  rec_helping: "Thanks per active member this week: {value}",
  why_helping:
    "People who can see that their help was useful are more inclined to help again.",
  do_helping:
    "Use `/thanks` yourself under solved questions and add the reason in one sentence. Others will follow the example.",
};

export const tHealth = createTranslator({ az, en });
