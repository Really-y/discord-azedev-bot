import { createTranslator } from "./translate.js";

/**
 * Per rule: `label` names the figure, `reason` says why it matters, `step` is
 * what to do, `how` and `alt` are two ways that take turns week by week, and
 * `done` is how to tell that it is finished.
 */
const az = {
  denied: "Bu əmr yalnız bot adminləri üçündür.",
  empty_title: "🩺 Hələ məlumat yoxdur",
  empty_body: [
    "Hesabat ilk tam gündən sonra dolmağa başlayır. Bot yalnız yeniləmədən sonrakı fəaliyyəti sayır.",
    "Bu vaxt üçün üç iş:",
    "1. `/ayar view` ilə kanalların və rolların təyin olunduğunu yoxla.",
    "2. Yeni üzvlərin ilk mesajına cavab verəcək 2-3 nəfərlə razılaş.",
    "3. Günün sualına ilk cavabı özün yaz ki, başqalarına başlamaq asan olsun.",
  ].join("\n"),

  step_title: "🧭 Bu həftənin addımı",
  step_continues: "Eyni addım davam edir: həftə {week}/4.",
  why: "**Niyə:** {label}: **{value}**. {reason}",
  how: "**Necə:** {text}",
  done: "**Hədəf:** {text}",
  later: "**Sonraya qalsın:** {steps}",
  no_problem: "Bu həftə heç bir göstərici xüsusi diqqət tələb etmir.",
  weak_week:
    "Son 7 gün əvvəlki 7 gündən sakit keçib: {list}. Bir həftəlik fərq təsadüf də ola bilər.",
  drop: "{name} {now} (əvvəl {before})",
  drop_active: "aktiv üzv",
  drop_dailyAnswers: "günün sualına cavab",
  drop_thanksGiven: "təşəkkür",
  optional: "Ən çox yaxşılaşma imkanı burada görünür:",
  waiting_title: "💬 Bir gündən çoxdur cavab gözləyirlər",
  waiting_body:
    "Bir cümlə də bəs edir. Özün cavab yaz və ya bilən birinə göndər. Kimsə “Reply” basmadan cavab yazıbsa, bot bunu bilməyə bilər:",
  waiting_step:
    "**Cavab gözləyən mesajlara cavab yaz**\n**Niyə:** cavab alanlar daha tez-tez yenidən yazır.\n**Hədəf:** aşağıdakı mesajların hər birinin ən azı bir cavabı var.",
  waiting_newcomer: "• 🌱 {url} · yeni üzv, bundan başla",
  waiting_asked: "köməkçi çağırılıb, “Reply” ilə cavab yoxdur",
  waiting_more: "Bunlardan başqa daha {count} mesaj cavab gözləyir.",
  uncovered:
    "Bu mövzularda köməkçi yoxdur: {topics}. Bilən bir üzvə `/preferences` ilə mövzu seçməyi təklif et.",
  hour_hint:
    "Günün sualının indiki saatı: {now}. Daha canlı vaxta keçirmək üçün: `/ayar daily-hour hour:{hour}`.",
  fine_title: "✅ Bu həftə düzəldiləsi bir şey yoxdur",
  fine_body: "Görünən rəqəmlərin heç biri indi xüsusi diqqət tələb etmir.",
  fine_strengths: "**Yaxşı gedir:**\n{list}\nBunları olduğu kimi davam etdir.",
  unknown_body:
    "Qiymət vermək üçün rəqəmlər hələ azdır. Bu vaxt hər icmada işə yarayan bir addım:",
  unknown_few:
    "Rəqəmlər və bazar günkü yekun həftədə ən azı 5 aktiv üzv olanda görünür: ondan az olanda ümumi rəqəmdən ayrı-ayrı üzvləri tanımaq olar. Ona qədər işə yarayan bir addım:",
  no_channel:
    "ℹ️ Addımın nəticəsini izləmək üçün həftəlik hesabat lazımdır. `/ayar channel` ilə “Admin hesabatı” kanalını təyin et.",

  follow_title_0: "🔁 Bu həftənin addımını izləyirik: {step}",
  follow_title_1: "🔁 Keçən həftənin addımı: {step}",
  follow_title_many: "🔁 {weeks} həftə əvvəlki addım: {step}",
  follow_then: "{label}: o vaxt **{then}**.",
  follow_then_now: "{label}: o vaxt **{then}**, indi **{now}**.",
  reading_early: "Müqayisə üçün hələ tezdir: {date} tarixindən mümkün olacaq.",
  reading_better: "Yaxşılaşıb.",
  reading_recovered:
    "Yenidən artıb. Belə azalmadan sonra say çox vaxt heç bir addım atılmadan da qalxır, ona görə bunu addımın nəticəsi saymaq olmaz.",
  reading_worse: "Pisləşib.",
  reading_same: "Təxminən eynidir: belə fərq təsadüfi də ola bilər.",
  reading_unclear: "Dəqiq müqayisə üçün məlumat azdır.",
  reading_other_question:
    "Son sorğunun sualı başqadır, ona görə müqayisə etmək olmur.",
  cause_unknown:
    "Səbəb başqa şey də ola bilər: bot addımın atılıb-atılmadığını bilmir.",
  settled: "Bu göstərici indi xüsusi diqqət tələb etmir.",

  figures_title: "🩺 Rəqəmlər",
  period: "Dünən daxil olmaqla tam günlər.",
  early_note:
    "⏳ Cəmi {days} tam günlük məlumat var. Üzv qrupları və iştirak göstəriciləri 14, adi həftə ilə müqayisə 28 gündən sonra görünür.",
  partial_note:
    "⏳ {days} günlük məlumat var. Üzv qrupları 28 günə görə hesablanır, ona görə əsas və müntəzəm üzvlər hələ az görünə bilər.",
  no_data: "Hələ göstərilmir (məlumat azdır və ya qrup kiçikdir): {list}.",
  footer:
    "Yalnız ümumi rəqəmlər. 5 nəfərdən kiçik qruplar gizlədilir. Fəaliyyətinin qeydini dayandıranlar daxil deyil, serverdən çıxanlar yalnız yeni üzv göstəricilərində sayılır. Diqqət hədləri təxminidir, elmi norma deyil.",

  figure: "{label}: **{value}**",
  under_five: "5 nəfərdən az",
  all_but_few: "çoxu (qalanı 5 nəfərdən az)",
  minutes: "{value} dəq",
  hours: "{value} saat",
  with_usual: "{value} (adətən {usual})",
  with_last_week: "{value} (keçən həftə {last})",
  pulse_question: "{value} (mövzu: {question})",

  activity_title: "Fəaliyyət",
  lifecycle_title: "Üzv qrupları (son 28 gün)",
  stage_new: "🌱 yeni (son 14 gündə qoşulan)",
  stage_core: "🔥 əsas (12+ aktiv gün)",
  stage_regular: "🙂 müntəzəm (4–11 gün)",
  stage_occasional: "👋 arabir (1–3 gün)",
  stage_cooling: "🍂 uzaqlaşan (son 14 gündə yoxdur)",
  stage_dormant: "💤 28 gündür görünməyən",
  newcomers_title: "Yeni üzvlər",
  participation_title: "İştirak (son 28 gün)",
  hours_title: "Canlı saatlar (son 28 gün)",
  best_window: "Paylaşım üçün ən canlı vaxt: **{from}–{to}**",

  place_welcome: "yeni üzvlər",
  place_community: "icma",
  place_daily: "günün sualı",
  place_greeters: "`/ayar role` ilə seçəcəyin “Qarşılayanlar”",
  place_time: "axşam saatları",

  label_weekly_drop: "Həftəlik aktiv üzv (7 gün)",
  reason_weekly_drop:
    "Bu, adi həftədən xeyli azdır. Kiçik serverdə belə azalma təsadüfən də olur. Bayram və ya imtahan həftəsidirsə, özü düzələ bilər.",
  step_weekly_drop: "Bir saatlıq canlı görüş keçir",
  how_weekly_drop:
    "Aşağıdakı düymə ilə gün və saatı təyin et (ən canlı vaxt: {time}), sonra {community} kanalında elan et. Mövzu sadə olsun: “Nə üzərində işləyirəm”. Tanıdığın 3 üzvü şəxsən dəvət et.",
  alt_weekly_drop:
    "Son bir ayda ən çox cavab yığan mövzunu tap və {community} kanalında davamını aç. Birgə hədəfi də yada sal: `/goal`.",
  done_weekly_drop: "Görüşə və ya mövzuya ən azı 5 nəfər qoşulub.",

  label_first_reply_rate: "İlk mesajına cavab alan yeni üzvlər (30 gün)",
  reason_first_reply_rate: "Cavab alan yeni üzv daha tez-tez yenidən yazır.",
  step_first_reply_rate: "Yeni üzvlərə cavab verəcək 2 nəfər tap",
  how_first_reply_rate:
    "Tez-tez onlayn olan 2 üzvə şəxsən yaz və razılaş. Sonra {greeters} rolunu onlara ver: ilk mesaj 20 dəqiqə cavabsız qalanda bot onlara xəbər edir.",
  alt_first_reply_rate:
    "{welcome} kanalında son iki həftəyə bax və cavabsız qalan ilk mesajlara özün cavab yaz. Cavabın sualla bitsin: “Nə üzərində işləyirsən?”",
  done_first_reply_rate: "Son 7 gündə heç bir ilk mesaj cavabsız qalmayıb.",

  label_first_reply_time:
    "Yeni üzvün ilk cavabı gözlədiyi vaxt (median, 30 gün)",
  reason_first_reply_time: "Tez cavab gələndə yeni üzv hələ onlayn ola bilər.",
  step_first_reply_time: "Qarşılayanlar arasında günü bölüşdür",
  how_first_reply_time:
    "{greeters} rolu olanlara şəxsən yaz və razılaş: biri gündüz, biri axşam baxsın.",
  alt_first_reply_time:
    "{greeters} rolu olanlara hazır cümlə göndər ki, cavab bir dəqiqə çəksin: “Xoş gəldin! Hazırda nə üzərində işləyirsən?”",
  done_first_reply_time:
    "Gündüz üçün bir, axşam üçün bir nəfər var, hər ikisi razıdır.",

  label_activation: "Qoşulandan sonra ilk mesajını yazanlar (30 gün)",
  reason_activation:
    "Çoxuna oxumaq bəs edir, bu normaldır. Yazmaq istəyib çəkinənlərə isə nümunə kömək edə bilər.",
  step_activation: "Yeni üzvlər üçün nümunə təqdimat yaz",
  how_activation:
    "{welcome} kanalında özün haqqında bir cümlə yaz və mesajı bərkit (pin): “Mən …, indi … üzərində işləyirəm”.",
  alt_activation:
    "Bu həftə qoşulan hər kəsə {welcome} kanalında adı ilə salam ver və bir asan sual yaz: “İndi nə öyrənirsən?”",
  done_activation:
    "Nümunə bərkidilib və bu həftə qoşulanların hamısına salam verilib.",

  label_retention: "İlk mesajını yazıb ikinci həftədə də gələn yeni üzvlər",
  reason_retention: "Tanış ad və ya yarımçıq söhbət qayıtmağa səbəb ola bilər.",
  step_retention: "Yeni üzvlərin əvvəlki söhbətinə qayıt",
  how_retention:
    "{welcome} kanalında 1-2 həftə əvvəl yazmış 3 nəfəri tap və hər birinin mesajına cavab yaz: “O məsələ necə oldu?”",
  alt_retention:
    "3 yeni üzvün hər birini eyni mövzu ilə məşğul olan köhnə bir üzvlə tanış et: ikisinin də adını kanalda @ ilə yaz və bir ortaq sual ver.",
  done_retention: "3 yeni üzvlə söhbət davam edir.",

  label_pulse_low: "Son sorğunun nəticəsi",
  reason_pulse_low:
    "Bunu üzvlər özləri deyib. Nəticədən sonra bir şeyin dəyişdiyini görsünlər.",
  step_pulse_low: "Sorğunun nəticəsinə cavab olaraq bir iş gör",
  how_pulse_low:
    "{community} kanalında nəticənin altında yaz: “Nə dəyişsə, bir bal yuxarı verərdin?” Gələn təkliflərdən birini bu həftə yerinə yetir.",
  how_pulse_belonging:
    "{community} kanalında həftədə bir ortaq iş başlat: hamı bir şəkil və ya link qoysun (“masam”, “bu həftəki xətam”). Hər paylaşana adı ilə cavab yaz.",
  how_pulse_competence:
    "{community} kanalında “Bu həftə nəyi həll etdin?” mövzusunu aç və hər cavaba nəyin yaxşı alındığını konkret yaz.",
  how_pulse_autonomy:
    "{community} kanalında növbəti mövzu və ya tədbir üçün üç variantlı səsvermə aç və qalib variantı bu həftə yerinə yetir.",
  how_pulse_energy:
    "{community} kanalında soruş: “Burada nə həvəs verir, nə yorur?” Yoran şeylərdən ən çox adı çəkiləni bu həftə dəyiş.",
  how_pulse_safety:
    "{community} kanalında özün sadə bir sual ver və bilmədiyini açıq yaz: “Bunu heç vaxt tam başa düşməmişəm”. Gələn ilk cavaba təşəkkür et.",
  how_pulse_usefulness:
    "{community} kanalında soruş: “Son vaxtlar burada nə işinə yaradı, nə yox?” Ən çox adı çəkilən mövzudan bu həftə bir nümunə və ya link paylaş.",
  alt_pulse_low:
    "Tanıdığın 3 üzvdən söhbət arasında soruş: “Burada sənə nə mane olur?” Eyni cavabı iki dəfə eşitsən, ondan başla.",
  done_pulse_low: "Bir iş görülüb və bunu {community} kanalında yazmısan.",

  label_concentration: "Ən aktiv {people} nəfərin mesaj payı",
  reason_concentration: "Onlar ara versə, kanallar sakitləşə bilər.",
  step_concentration: "Az yazan üzvləri söhbətə qat",
  how_concentration:
    "Ən çox yazan üzvlərə təşəkkür et və xahiş et: cavab yazandan sonra mövzunu bilən başqa bir üzvü də adı ilə söhbətə çağırsınlar.",
  alt_concentration:
    "Bu həftə 3 sualın hər birini mövzunu bilən, amma az yazan bir üzvə ünvanla: “Səncə, necə etmək olar?”",
  done_concentration: "Bu həftə ən azı 3 mövzuya az yazan üzv də qoşulub.",

  label_cooling: "Əvvəl aktiv olub son 14 gündə gəlməyənlər",
  reason_cooling:
    "Onlar icmanı artıq tanıyır. Niyə gəlmədiklərini bu rəqəm göstərmir.",
  step_cooling: "Hansı mövzunun çatmadığını soruş",
  how_cooling:
    "{community} kanalında hamıya sual ver: “Burada hansı mövzu çatmır?” Ən çox səs yığan mövzunu bu həftə aç.",
  alt_cooling:
    "Əvvəllər canlı keçən bir söhbəti və ya görüşü bərpa et və {community} kanalında elan et. Heç kimə “niyə yoxsan?” yazma.",
  done_cooling: "Mövzu açılıb və ən azı 5 nəfər yazıb.",

  label_daily_question: "Günün sualına ən azı bir dəfə cavab verənlər",
  reason_daily_question:
    "İlk iki-üç cavab görünəndə qalanları daha rahat yazır.",
  step_daily_question: "Günün sualına ilk cavabı özün yaz",
  how_daily_question:
    "5 gün {daily} kanalında sual çıxandan sonra iki saat ərzində bir cümləlik cavab yaz və gələn hər cavaba reaksiya ver.",
  alt_daily_question:
    "2 üzvlə razılaş: {daily} kanalında ilk cavabı növbə ilə onlar yazsın. Sual maraqsızdırsa və hələ cavab yoxdursa, `/daily trigger` ilə dəyiş.",
  done_daily_question: "5 gün dalbadal hər sualın ən azı 3 cavabı var.",

  label_stickiness:
    "Orta hesabla bir gündə gələnlər (həftəlik aktiv üzvlər arasında)",
  reason_stickiness:
    "Sabit gün olanda üzv nə vaxt qayıdacağını əvvəlcədən bilir.",
  step_stickiness: "Həftənin bir gününə sabit mövzu təyin et",
  how_stickiness:
    "{community} kanalında çərşənbə günü “Nə üzərində işləyirsən?” mövzusunu aç (ən canlı vaxt: {time}). Hər həftə eyni gün, eyni saat.",
  alt_stickiness:
    "Sabit mövzunu növbəti həftə aparmaq üçün bir üzvlə razılaş ki, sən olmayanda da davam etsin.",
  done_stickiness: "Mövzu vaxtında açılıb və sonunda növbəti tarix yazılıb.",

  thanks_so_far: "Addım veriləndən bəri: **{count}**.",
  thanks_reached: "✅ Addım veriləndən bəri: **{count}**.",
  week_dailyAnswers: "Günün sualına cavab (7 gün)",
  week_thanksGiven: "Təşəkkür (7 gün)",
  with_week_before: "{now} (əvvəlki 7 gün: {before})",
  label_helping: "Hər 10 aktiv üzvə həftədə düşən təşəkkür",
  reason_helping:
    "Köməyinin işə yaradığını görən adam yenə kömək etməyə meylli olur.",
  step_helping: "Köməyə görə təşəkkürləri artır",
  how_helping:
    "Bu həftə həll olunan 3 sual tap və kömək edənə `/thanks` yaz. Səbəbini bir cümlə ilə de: “Deploy xətasını tapdı”.",
  alt_helping:
    "Sualı həll olunan 3 nəfərə xatırlat: kömək edən mesaja cavab olaraq `!təşəkkür` yazsın.",
  done_helping: "Ən azı 3 yeni təşəkkür var.",
};

const en: Record<keyof typeof az, string> = {
  denied: "Only bot admins can use this command.",
  empty_title: "🩺 No data yet",
  empty_body: [
    "The report starts to fill after the first full day. The bot only counts activity since the update.",
    "Three things to do in the meantime:",
    "1. Check with `/ayar view` that channels and roles are set.",
    "2. Agree with 2-3 people who will reply to newcomers' first messages.",
    "3. Write the first answer to the daily question yourself, so it is easier for others to start.",
  ].join("\n"),

  step_title: "🧭 This week's step",
  step_continues: "The same step continues: week {week} of 4.",
  why: "**Why:** {label}: **{value}**. {reason}",
  how: "**How:** {text}",
  done: "**Done when:** {text}",
  later: "**For later:** {steps}",
  no_problem: "No figure needs special attention this week.",
  weak_week:
    "The last 7 days were quieter than the 7 before: {list}. One week can also be chance.",
  drop: "{name} {now} (before {before})",
  drop_active: "active members",
  drop_dailyAnswers: "answers to the daily question",
  drop_thanksGiven: "thanks",
  optional: "The most room to improve seems to be here:",
  waiting_title: "💬 Waiting for an answer for more than a day",
  waiting_body:
    "One sentence is enough. Reply yourself or pass it on to someone who knows. If somebody answered without using “Reply”, the bot may not know:",
  waiting_step:
    "**Answer the messages that are waiting**\n**Why:** people who get an answer write again more often.\n**Done when:** each message below has at least one answer.",
  waiting_newcomer: "• 🌱 {url} · new member, start here",
  waiting_asked: "helpers were called, no reply yet",
  waiting_more: "More waiting besides these: {count}.",
  uncovered:
    "Nobody has offered to help with: {topics}. Suggest to a member who knows it that they pick topics in `/preferences`.",
  hour_hint:
    "The daily question goes out at {now} now. For a livelier time: `/ayar daily-hour hour:{hour}`.",
  fine_title: "✅ Nothing needs fixing this week",
  fine_body: "None of the figures shown needs special attention now.",
  fine_strengths: "**Going well:**\n{list}\nKeep these as they are.",
  unknown_body:
    "There is not enough data to judge yet. Meanwhile, a step that helps in any community:",
  unknown_few:
    "Figures and the Sunday recap appear when at least 5 members are active in a week: with fewer, a total would give away who did what. Until then, a step that helps:",
  no_channel:
    "ℹ️ Following up on a step needs the weekly report. Set the “Admin report” channel with `/ayar channel`.",

  follow_title_0: "🔁 Tracking this week's step: {step}",
  follow_title_1: "🔁 Last week's step: {step}",
  follow_title_many: "🔁 The step from {weeks} weeks ago: {step}",
  follow_then: "{label}: then **{then}**.",
  follow_then_now: "{label}: then **{then}**, now **{now}**.",
  reading_early: "Too early to compare; that can be done from {date}.",
  reading_better: "Better.",
  reading_recovered:
    "Up again. After a drop like this the number often rises without any step, so this does not show that the step worked.",
  reading_worse: "Worse.",
  reading_same: "About the same: a difference this small can be chance.",
  reading_unclear: "Not enough data for an exact comparison.",
  reading_other_question:
    "The last poll asked a different question, so the two cannot be compared.",
  cause_unknown:
    "The cause may be something else: the bot does not know whether the step was taken.",
  settled: "This figure does not need attention now.",

  figures_title: "🩺 Figures",
  period: "Complete days, ending yesterday.",
  early_note:
    "⏳ Complete days of data so far: {days}. Member groups and participation figures appear after 14 days, the comparison with a usual week after 28.",
  partial_note:
    "⏳ Days of data so far: {days}. Member groups are based on 28 days, so core and regular members may still look few.",
  no_data: "Not shown yet (little data or a small group): {list}.",
  footer:
    "Totals only. Groups under 5 people are hidden. Members who turned recording off are not included; those who left count only in the newcomer figures. The limits for attention are rules of thumb, not scientific norms.",

  figure: "{label}: **{value}**",
  under_five: "fewer than 5 people",
  all_but_few: "most (all but fewer than 5)",
  minutes: "{value} min",
  hours: "{value} h",
  with_usual: "{value} (usually {usual})",
  with_last_week: "{value} (last week {last})",
  pulse_question: "{value} (topic: {question})",

  activity_title: "Activity",
  lifecycle_title: "Member groups (last 28 days)",
  stage_new: "🌱 new (joined in the last 14 days)",
  stage_core: "🔥 core (12+ active days)",
  stage_regular: "🙂 regular (4–11 days)",
  stage_occasional: "👋 occasional (1–3 days)",
  stage_cooling: "🍂 cooling (absent for the last 14 days)",
  stage_dormant: "💤 not seen for 28 days",
  newcomers_title: "Newcomers",
  participation_title: "Participation (last 28 days)",
  hours_title: "Liveliest hours (last 28 days)",
  best_window: "Best time to post: **{from}–{to}**",

  place_welcome: "the newcomer channel",
  place_community: "the community channel",
  place_daily: "the daily question channel",
  place_greeters: "the greeter role (chosen with `/ayar role`)",
  place_time: "the evening",

  label_weekly_drop: "Weekly active members (7 days)",
  reason_weekly_drop:
    "This is well below a usual week. On a small server that also happens by chance. In a holiday or exam week it may pass by itself.",
  step_weekly_drop: "Hold a one-hour live session",
  how_weekly_drop:
    "Set a day and time with the button below (liveliest: {time}), then announce it in {community}. Keep the topic simple: “What I'm working on”. Personally invite 3 members you know.",
  alt_weekly_drop:
    "Find the topic with the most replies in the last month and open a follow-up in {community}. Remind people of the shared goal too: `/goal`.",
  done_weekly_drop: "At least 5 people joined the session or the thread.",

  label_first_reply_rate:
    "Newcomers who got a reply to their first message (30 days)",
  reason_first_reply_rate: "Newcomers who get a reply write again more often.",
  step_first_reply_rate: "Find 2 people to reply to newcomers",
  how_first_reply_rate:
    "Ask 2 members who are often online whether they would do it. Then give them {greeters}: the bot tells them about a first message left without a reply for 20 minutes.",
  alt_first_reply_rate:
    "Look through the last two weeks in {welcome} and answer the first messages nobody replied to. End with a question: “What are you working on?”",
  done_first_reply_rate:
    "No first message from the last 7 days is without a reply.",

  label_first_reply_time:
    "A newcomer's wait for the first reply (median, 30 days)",
  reason_first_reply_time:
    "With a quick reply, the newcomer may still be online.",
  step_first_reply_time: "Split the day between greeters",
  how_first_reply_time:
    "Message the people with {greeters} and agree: one looks in during the day, one in the evening.",
  alt_first_reply_time:
    "Send the people with {greeters} a ready sentence, so a reply takes a minute: “Welcome! What are you working on right now?”",
  done_first_reply_time:
    "There is one person for the day and one for the evening, and both agreed.",

  label_activation: "Wrote a first message after joining (30 days)",
  reason_activation:
    "For many, reading is enough, and that is fine. An example may help those who want to write but hesitate.",
  step_activation: "Write a sample introduction for newcomers",
  how_activation:
    "Write one sentence about yourself in {welcome} and pin it: “I'm …, currently working on …”.",
  alt_activation:
    "Greet everyone who joined this week by name in {welcome} and ask one easy question: “What are you learning now?”",
  done_activation:
    "The sample is pinned and everyone who joined this week was greeted.",

  label_retention: "Came back in the second week after a first message",
  reason_retention:
    "A familiar name or an unfinished conversation can be a reason to come back.",
  step_retention: "Return to newcomers' earlier conversations",
  how_retention:
    "Find 3 people who wrote in {welcome} 1-2 weeks ago and reply to their message: “How did that turn out?”",
  alt_retention:
    "Introduce each of 3 newcomers to a longer-standing member with the same interest: mention both in the channel and ask one shared question.",
  done_retention: "The conversation goes on with 3 newcomers.",

  label_pulse_low: "Result of the last poll",
  reason_pulse_low:
    "Members said this themselves. Let them see that something changes after a result.",
  step_pulse_low: "Do one thing in answer to the poll",
  how_pulse_low:
    "Write under the result in {community}: “What would have to change for you to answer one point higher?” Carry out one of the suggestions this week.",
  how_pulse_belonging:
    "Start one shared thing a week in {community}: everyone posts a picture or a link (“my desk”, “this week's bug”). Reply to each person by name.",
  how_pulse_competence:
    "Open “What did you solve this week?” in {community} and tell each person specifically what went well.",
  how_pulse_autonomy:
    "Open a vote with three options for the next topic or event in {community}, and carry out the winner this week.",
  how_pulse_energy:
    "Ask in {community}: “What here gives you energy, and what drains it?” Of the things that drain, change the one named most this week.",
  how_pulse_safety:
    "Ask a simple question in {community} yourself and admit that you don't know: “I never fully understood this”. Thank the first person who answers.",
  how_pulse_usefulness:
    "Ask in {community}: “What has been useful to you here lately, and what hasn't?” Share one example or link this week on the topic named most.",
  alt_pulse_low:
    "Ask 3 members you know, in conversation: “What gets in your way here?” If you hear the same answer twice, start there.",
  done_pulse_low: "One thing is done and you have said so in {community}.",

  label_concentration: "Share of messages from the {people} most active",
  reason_concentration: "If they take a break, the channels may go quieter.",
  step_concentration: "Draw quieter members in",
  how_concentration:
    "Thank the people who write most and ask them: after answering, bring in one more member who knows the topic, by name.",
  alt_concentration:
    "This week, direct each of 3 questions to a member who knows the topic but writes little: “How would you do it?”",
  done_concentration:
    "In at least 3 threads this week, a quieter member joined in.",

  label_cooling: "Were active before, absent for the last 14 days",
  reason_cooling:
    "They already know the community. This figure does not show why they are away.",
  step_cooling: "Ask which topic is missing",
  how_cooling:
    "Ask everyone in {community}: “Which topic do you miss here?” Open the one with the most votes this week.",
  alt_cooling:
    "Bring back a discussion or meetup that used to be lively and announce it in {community}. Don't write “why are you gone?” to anyone.",
  done_cooling: "The topic is open and at least 5 people have written.",

  label_daily_question: "Answered at least one daily question",
  reason_daily_question:
    "Once two or three answers are visible, others write more easily.",
  step_daily_question: "Write the first answer to the daily question yourself",
  how_daily_question:
    "On 5 days, write a one-sentence answer in {daily} within two hours of the question and react to each answer that comes in.",
  alt_daily_question:
    "Agree with 2 members that they take turns writing the first answer in {daily}. If a question is dull and has no answers yet, replace it with `/daily trigger`.",
  done_daily_question:
    "Every question has at least 3 answers, 5 days in a row.",

  label_stickiness: "Share of weekly active members here on an average day",
  reason_stickiness:
    "With a fixed day, members know in advance when to come back.",
  step_stickiness: "Give one day of the week a fixed topic",
  how_stickiness:
    "On Wednesday, open a “What are you working on?” thread in {community} (liveliest: {time}). Same day, same time, every week.",
  alt_stickiness:
    "Agree with a member who will run next week's thread, so that it goes on without you.",
  done_stickiness: "The thread opened on time and ends with the next date.",

  thanks_so_far: "Since the step was given: **{count}**.",
  thanks_reached: "✅ Since the step was given: **{count}**.",
  week_dailyAnswers: "Answers to the daily question (7 days)",
  week_thanksGiven: "Thanks (7 days)",
  with_week_before: "{now} (the 7 days before: {before})",
  label_helping: "Thanks per 10 active members per week",
  reason_helping:
    "People who can see that their help was useful are more inclined to help again.",
  step_helping: "Get more people thanked for helping",
  how_helping:
    "Find 3 questions solved this week and use `/thanks` for whoever helped. Say why in one sentence: “Found the deploy bug”.",
  alt_helping:
    "Remind 3 people whose question was solved: they can reply `!thanks` to the message that helped.",
  done_helping: "There are at least 3 new thank-yous.",
};

export const tHealth = createTranslator({ az, en });
