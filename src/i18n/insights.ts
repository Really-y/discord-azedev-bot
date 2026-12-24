import { createTranslator } from "./translate.js";

const az = {
  consent_title: "🔍 Fəaliyyət icmalın",
  consent_body: [
    "Bu icmal son 28 gündə nə etdiyini göstərir və bir kiçik addım təklif edir. Saylar yalnız **öz** əvvəlki günlərinlə və `/quiz` nəticənlə müqayisə olunur, başqa üzvlərlə yox.",
    "**Nəyə baxılır:** yalnız saylara. Bunlar aktiv günlər, mesajlar və onlardan neçəsinin cavab (reply) olduğu, cavab gözləyən suallara və yeni üzvlərə yazdığın cavablar, aldığın təşəkkürlər, səsli kanalda keçirdiyin dəqiqələr, Coffee Roulette görüşləri, neçə kanalda yazdığın, günün sualına cavablar və tamamladığın tapşırıqlardır. Mesajlarının mətni və kimə cavab yazdığın saxlanmır. Bot təklif etdiyi son addımı yadda saxlayır ki, növbəti dəfə nə alındığını görəsən.",
    "**Kim görür:** yalnız sən.",
    "**Necə imtina etmək olar:** icmalın altındakı “Razılığı geri götür” düyməsi ilə, istədiyin vaxt.",
  ].join("\n\n"),
  consent_button: "Razıyam, icmalı göstər",
  disclaimer:
    "Bu, fəaliyyət saylarının xülasəsidir. Əhvalın, xarakterin və ya sağlamlığın haqqında heç nə demir.",
  opted_out:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə göstəriləcək məlumat yoxdur. Yenidən açmaq üçün: `/mydata resume`.",
  withdraw: "Razılığı geri götür",
  withdrawn_title: "Razılıq geri götürüldü",
  withdrawn_body:
    "Bot artıq sənin üçün icmal hazırlamır. Gündəlik saylar silinmir: onlar tapşırıqlar və seriya üçün lazımdır. Fikrini dəyişsən, `/insights` yaz.",

  report_title: "🔍 Son 28 günün icmalı",
  report_intro: "Yalnız sən görürsən.",
  versus:
    "Mötərizədəki saylar öz əvvəlki 28 gününə aiddir. Belə saylar özü də xeyli dəyişir, ona görə fərq hələ dəyişiklik demək deyil.",
  no_comparison:
    "Əvvəlki 28 gün üçün kifayət qədər məlumat yoxdur, ona görə müqayisə hələ göstərilmir.",
  last_weeks:
    "Dünənə qədərki 7 gün: {replies} cavab, {days} aktiv gün. Ondan əvvəlki 7 gün: {repliesBefore} cavab, {daysBefore} aktiv gün. Belə saylar həftədən həftəyə özü də xeyli dəyişir.",
  before: "(əvvəl {count})",

  dim_connection: "🤝 **Əlaqə**",
  dim_contribution: "🛠️ **Töhfə**",
  dim_consistency: "📆 **Müntəzəmlik**",
  dim_curiosity: "🔭 **Müxtəliflik**",
  fact_replies: "yazdığın cavab: **{count}**",
  fact_voiceMinutes: "səsli kanalda keçirdiyin dəqiqə: **{count}**",
  reply_share: "hər 10 mesajından cavab olanı: təxminən **{count}**",
  fact_coffeeChats: "Coffee Roulette görüşü: **{count}**",
  fact_messages: "mesaj: **{count}**",
  fact_questionsAnswered: "cavab gözləyən suallara verdiyin cavab: **{count}**",
  fact_newcomerReplies: "yeni üzvlərə cavab: **{count}**",
  fact_thanksReceived: "aldığın təşəkkür: **{count}**",
  fact_dailyAnswers: "günün sualına cavab: **{count}**",
  fact_activeDays: "aktiv gün: **{count}**",
  fact_extraChannels: "eyni gün yazdığın əlavə kanallar: **{count}**",
  fact_questsCompleted: "bitirdiyin tapşırıq: **{count}**",

  enjoy_title: "🧭 Nəyi seçmisən, nə edirsən",
  enjoy_helper:
    "`/quiz` ilə kömək etməyi seçmisən. Burada cavab gözləyən suallara cavabın: **{questionsAnswered}**, yeni üzvlərə cavab: **{newcomerReplies}**.",
  enjoy_connector:
    "`/quiz` ilə insanlarla söhbəti seçmisən. Burada yazdığın cavab: **{replies}**, səsli kanalda keçirdiyin dəqiqə: **{voiceMinutes}**.",
  enjoy_achiever:
    "`/quiz` ilə aydın hədəfi seçmisən. Burada bitirdiyin tapşırıq: **{questsCompleted}**. Tapşırıqların bir hissəsi adi yazışma zamanı özü tamamlanır.",
  enjoy_explorer:
    "`/quiz` ilə yeni mövzuları seçmisən. Burada eyni gün yazdığın əlavə kanallar: **{extraChannels}**.",
  enjoy_yes: "Saylara görə, bunu burada artıq edirsən.",
  enjoy_no: "İstəsən, burada bunun üçün imkan var.",

  step_title: "👣 Bir kiçik addım",
  last_step_title: "↩️ Keçən dəfəki addım",
  last_step: "“{step}”",
  last_step_skipped: "Bu addım sənə uyğun olmaya bilər. Aşağıda başqası var.",
  since: "O vaxtdan bəri {fact}",
  when_hint:
    "Addımın vaxtını indidən seçsən, məsələn, “sabah nahardan sonra”, başlamaq asan olar.",
  target_waiting:
    "Buradan başla: <#{channel}> · [cavab gözləyən mesaj]({url}). Tam cavabı bilmirsənsə, dəqiqləşdirici bir sual yaz.",
  target_next_question: "Bu, növbəti sual üçündür.",
  target_question: "Günün sualı: **{question}**",
  quiz_hint: "`/quiz` suallarına cavab versən, bu təklif sənə daha uyğun olar.",
  live_title: "🕘 Serverin ən canlı vaxtı",
  live_body: "**{from}–{to}**. Son 28 gündə ən çox mesaj bu vaxt yazılıb.",
  rest_title: "🌿 Ara vermək olar",
  rest_body:
    "Demək olar ki, hər gün buradasan. İstədiyin vaxt ara ver: seriya üçün həftədə bir gün bəsdir, səviyyən və xalların isə yerində qalır.",

  thin_title: "🔍 Hələ məlumat azdır",
  thin_body:
    "Son 28 gündə aktiv günlərinin sayı: {days}. İcmal ən azı {needed} aktiv gün olanda hazırlanır. Reaksiya verdiyin gün də sayılır.",

  step_connection:
    "Növbəti dəfə mesaja reaksiya vermək istəyəndə onun yerinə bir cümləlik cavab yaz (reply).",
  step_connection_helper:
    "Cavabsız qalan bir suala yaz. Həlli bilməsən, “bunu yoxlamısan?” da kömək edir.",
  step_connection_connector:
    "Çoxdan yazışmadığın bir üzvün mesajına cavab ver və bir sual əlavə et.",
  step_connection_achiever:
    "Qarşıdakı günlər üçün bir hədəf: 3 fərqli üzvə cavab yaz (reply).",
  step_connection_explorer:
    "Maraqlı link paylaşan üzvdən onu harada tapdığını soruş.",

  step_contribution:
    "Günün sualına bir cümlə ilə cavab ver. Öz təcrübəndən bir misal bəs edir.",
  step_contribution_helper: "Yeni üzvlərdən birinin ilk mesajına cavab yaz.",
  step_contribution_connector:
    "Kiminsə sualını görəndə cavabında bu mövzunu bilən başqa üzvü də çağır.",
  step_contribution_achiever:
    "Bir sualı axıra qədər apar: cavab yaz, sonra cavabın işə yarayıb-yaramadığını soruş.",
  step_contribution_explorer:
    "Bu həftə öyrəndiyin bir şeyi günün sualına cavabında misal çək.",

  step_consistency:
    "Həftədə iki gün seç və həmin günlər bir mesaj yaz. Hər gün gəlmək lazım deyil.",
  step_consistency_helper:
    "Həftədə iki dəfə 5 dəqiqə ayır və yalnız cavabsız suallara bax.",
  step_consistency_connector:
    "Bir üzvlə həftəlik vaxt təyin et, məsələn, çərşənbə günü 15 dəqiqəlik səsli söhbət.",
  step_consistency_achiever:
    "Həftədə iki gün seç və həmin günlər bir tapşırıq bitir. Qalan günlər üçün plan qurma.",
  step_consistency_explorer:
    "Həftədə iki dəfə bir kanalı oxu və orada bir sual ver.",

  step_curiosity: "Adətən yazmadığın bir kanalda bir mesaj yaz.",
  step_curiosity_helper:
    "Bildiyin mövzudan kənar bir kanalda cavabsız qalan suala bax.",
  step_curiosity_connector:
    "Tanıdığın bir üzvün yazdığı, sənin isə yazmadığın kanalda söhbətə qoşul.",
  step_curiosity_achiever:
    "Bugünkü tapşırıqlardan adətən etmədiyini seç və yalnız onu bitir.",
  step_curiosity_explorer:
    "Kanal siyahısında ən az tanıdığını aç və orada bir sual ver.",

  step_balanced_0:
    "Bu həftə bir sual seç və həll olunana qədər kömək et. Belə sual yoxdursa, bu həftə öyrəndiyin bir şeyi bir cümlə ilə paylaş.",
  step_balanced_1:
    "Bu həftə az yazan bir üzvü söhbətə qat, ondan soruş: “Sən bunu necə edirsən?”",
  step_balanced_2:
    "Bu həftə həll etdiyin bir problemi iki cümlə ilə yaz: nə işləmirdi və səbəb nə idi.",
  step_balanced_3:
    "Son vaxtlar cavab verdiyin bir suala qayıt və soruş: “Alındımı?”",
  step_balanced_4:
    "Səsli kanalda 15 dəqiqəlik söhbət üçün vaxt təklif et və mövzunu əvvəlcədən yaz.",
  step_balanced_5:
    "Bu həftə birinə təşəkkür yaz və səbəbini də de: nəyi asanlaşdırdı?",

  start_silent: "Bəyəndiyin bir mesaja reaksiya ver. Yazmaq məcburi deyil.",
  start: "Günün sualına cavab ver. Bir cümlə bəs edir.",
  start_no_question: "İndi nə üzərində işlədiyini bir cümlə ilə yaz.",
  start_helper: "Bir kanal aç, cavabsız qalan bir suala qısa cavab yaz.",
  start_connector: "Özünü bir cümlə ilə təqdim et və başqasına bir sual ver.",
  start_achiever: "Bu gün yalnız bir tapşırığı bitir, ən asanını seç.",
  start_explorer:
    "Bu yaxınlarda tapdığın bir linki paylaş və niyə maraqlı olduğunu yaz.",

  ai_button: "AI ilə qısa şərh",
  ai_note: "AI düyməsi yalnız bu sayları göndərir, adını və ID-ni yox.",
  ai_title: "💬 Qısa şərh",
  ai_footer:
    "Şərhi AI yazıb, səhv edə bilər. Ona yalnız icmaldakı saylar göndərilib, adın və ID-n yox. Bu, sənə verilən qiymət deyil.",
  ai_cooldown:
    "Şərh saatda bir dəfə hazırlanır. {minutes} dəqiqə sonra yenə bas.",
  ai_down:
    "AI hazırda cavab vermir. İcmalındakı saylar və addım olduğu kimi qalır. Bir saat sonra yenə yoxla.",
};

const en: Record<keyof typeof az, string> = {
  consent_title: "🔍 Your activity summary",
  consent_body: [
    "This summary shows what you did in the last 28 days and suggests one small step. It compares you only with **your own** earlier days and your `/quiz` result, never with other members.",
    "**What is analysed:** only counts. These are active days, messages and how many of them were replies, your answers to waiting questions and to newcomers, thanks received, voice minutes, Coffee Roulette meetings, how many channels you wrote in, daily question answers and completed quests. The text of your messages and who you reply to are not stored. The bot remembers the last step it suggested, so that you can see what came of it.",
    "**Who sees it:** only you.",
    "**How to withdraw:** with the “Withdraw consent” button under the summary, at any time.",
  ].join("\n\n"),
  consent_button: "I agree, show my summary",
  disclaimer:
    "This summarises activity counts. It says nothing about your mood, character or health.",
  opted_out:
    "You turned activity recording off, so there is nothing to show. To turn it back on: `/mydata resume`.",
  withdraw: "Withdraw consent",
  withdrawn_title: "Consent withdrawn",
  withdrawn_body:
    "The bot no longer prepares a summary for you. Daily counts stay, because quests and streaks use them. If you change your mind, type `/insights`.",

  report_title: "🔍 Your last 28 days",
  report_intro: "Only you can see this.",
  versus:
    "The numbers in brackets are from your own previous 28 days. Counts like these vary a lot by themselves, so a difference is not yet a change.",
  no_comparison:
    "There is not enough data for your previous 28 days, so there is no comparison yet.",
  last_weeks:
    "The 7 days up to yesterday: replies {replies}, active days {days}. The 7 days before: replies {repliesBefore}, active days {daysBefore}. Counts like these vary a lot from week to week by themselves.",
  before: "(before: {count})",

  dim_connection: "🤝 **Connection**",
  dim_contribution: "🛠️ **Contribution**",
  dim_consistency: "📆 **Consistency**",
  dim_curiosity: "🔭 **Variety**",
  fact_replies: "replies written: **{count}**",
  fact_voiceMinutes: "minutes in voice: **{count}**",
  reply_share: "replies among every 10 messages: about **{count}**",
  fact_coffeeChats: "Coffee Roulette meetings: **{count}**",
  fact_messages: "messages: **{count}**",
  fact_questionsAnswered: "waiting questions you answered: **{count}**",
  fact_newcomerReplies: "replies to newcomers: **{count}**",
  fact_thanksReceived: "thanks received: **{count}**",
  fact_dailyAnswers: "daily questions answered: **{count}**",
  fact_activeDays: "active days: **{count}**",
  fact_extraChannels: "writing in another channel on the same day: **{count}**",
  fact_questsCompleted: "quests finished: **{count}**",

  enjoy_title: "🧭 What you chose and what you do",
  enjoy_helper:
    "With `/quiz` you chose helping. Waiting questions you answered here: **{questionsAnswered}**, replies to newcomers: **{newcomerReplies}**.",
  enjoy_connector:
    "With `/quiz` you chose talking with people. Replies you wrote here: **{replies}**, minutes in voice: **{voiceMinutes}**.",
  enjoy_achiever:
    "With `/quiz` you chose clear goals. Quests you completed here: **{questsCompleted}**. Some of them complete by themselves while you chat.",
  enjoy_explorer:
    "With `/quiz` you chose new topics. Writing in another channel on the same day: **{extraChannels}**.",
  enjoy_yes: "Going by the counts, you already do this here.",
  enjoy_no: "If you like, you can do more of it here.",

  step_title: "👣 One small step",
  last_step_title: "↩️ The step from last time",
  last_step: "“{step}”",
  last_step_skipped: "That step may not suit you. There is another below.",
  since: "Since then: {fact}",
  when_hint:
    "It gets easier if you choose now when to do it, such as “tomorrow after lunch”.",
  target_waiting:
    "Start here: <#{channel}> · [a message waiting for an answer]({url}). If you don't know the full answer, ask a question that narrows it down.",
  target_next_question: "This is for the next question.",
  target_question: "Today's question: **{question}**",
  quiz_hint: "Take `/quiz` and this suggestion will fit you better.",
  live_title: "🕘 When the server is liveliest",
  live_body:
    "**{from}–{to}**. This is when the most messages were written in the last 28 days.",
  rest_title: "🌿 A break is fine",
  rest_body:
    "You are here almost every day. Take a break whenever you like: one day a week keeps your streak, and your level and points stay.",

  thin_title: "🔍 Not enough data yet",
  thin_body:
    "Active days in the last 28: {days}. The summary is ready once you have {needed} active days. A day with a reaction counts too.",

  step_connection:
    "Next time you are about to react to a message, write a one-sentence reply instead.",
  step_connection_helper:
    "Reply to a question nobody has answered. If you don't know the fix, “have you checked this?” helps too.",
  step_connection_connector:
    "Reply to a member you haven't talked to in a while, and add a question.",
  step_connection_achiever:
    "One goal for this week: reply to 3 different members.",
  step_connection_explorer:
    "Ask a member who shared an interesting link where they found it.",

  step_contribution:
    "Answer the daily question in one sentence. One example from your own experience is enough.",
  step_contribution_helper: "Reply to a new member's first message.",
  step_contribution_connector:
    "When you see a question, reply and call in another member who knows the topic.",
  step_contribution_achiever:
    "Take one question all the way: reply, then ask whether it worked.",
  step_contribution_explorer:
    "Use something you learned this week as an example in your daily question answer.",

  step_consistency:
    "Pick two days a week and write one message on each. You don't need to come every day.",
  step_consistency_helper:
    "Set aside 5 minutes twice a week and look only at unanswered questions.",
  step_consistency_connector:
    "Agree on a weekly time with one member, such as a 15-minute voice chat on Wednesday.",
  step_consistency_achiever:
    "Set a one-quest goal for two days a week. Leave the other days unplanned.",
  step_consistency_explorer:
    "Twice a week, read one channel and ask one question there.",

  step_curiosity: "Write one message in a channel you don't usually use.",
  step_curiosity_helper:
    "Look for an unanswered question in a channel outside your usual topic.",
  step_curiosity_connector:
    "Join a conversation in a channel where someone you know writes and you don't.",
  step_curiosity_achiever:
    "Today, pick the kind of quest you usually skip and finish only that one.",
  step_curiosity_explorer:
    "Open the channel you know least and ask one question there.",

  step_balanced_0:
    "This week, pick one question and help until it is solved. If there is none, share one thing you learned this week in a sentence.",
  step_balanced_1:
    "This week, draw a member who writes little into a conversation. Ask them: “How do you do this?”",
  step_balanced_2:
    "This week, describe a problem you solved in two sentences: what did not work, and why.",
  step_balanced_3:
    "This week, go back to a question you answered and ask: “Did it work?”",
  step_balanced_4:
    "Suggest a time for a 15-minute talk in a voice channel, and name the topic in advance.",
  step_balanced_5:
    "This week, thank someone and say why: what did they make easier?",

  start_silent: "React to a message you like. You don't have to write.",
  start: "Answer the daily question. One sentence is enough.",
  start_no_question: "Write in one sentence what you are working on now.",
  start_helper:
    "Open a channel and write a short reply to an unanswered question.",
  start_connector:
    "Introduce yourself in one sentence and ask someone a question.",
  start_achiever: "Finish just one quest today, the easiest one.",
  start_explorer:
    "Share a link you found recently and say why it is interesting.",

  ai_button: "Short AI comment",
  ai_note: "The AI button sends only these counts, not your name or ID.",
  ai_title: "💬 Short comment",
  ai_footer:
    "Written by AI, so it can be wrong. It got only the counts in your summary, not your name or ID. It is not an assessment of you.",
  ai_cooldown: "A comment is available once an hour. Minutes left: {minutes}.",
  ai_down:
    "The AI is not answering right now. The counts and the step in your summary stay as they are. Try again in an hour.",
};

export const tInsights = createTranslator({ az, en });
