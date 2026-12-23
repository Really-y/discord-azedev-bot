import { createTranslator } from "./translate.js";

const az = {
  consent_title: "🔍 Fəaliyyət icmalın",
  consent_body: [
    "Bu icmal son 28 gündə nə etdiyini göstərir və bir kiçik addım təklif edir. Yalnız **öz** əvvəlki 28 gününlə və `/quiz` nəticənlə müqayisə olunur, başqa üzvlərlə yox.",
    "**Nəyə baxılır:** yalnız saylara: aktiv günlər, cavablar (reply), aldığın təşəkkürlər, səsli kanalda dəqiqələr, yazdığın kanallar, günün sualına cavablar və tamamladığın tapşırıqlar. Mesajlarının mətni və kimə cavab yazdığın saxlanmır. Təklif olunan son addım yadda qalır ki, növbəti dəfə nə alındığını görəsən.",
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
  versus: "Mötərizədə öz əvvəlki 28 günün göstərilir.",
  no_comparison:
    "Əvvəlki 28 gün üçün kifayət qədər məlumat yoxdur, ona görə müqayisə hələ göstərilmir.",
  before: "(əvvəl {count})",

  dim_connection: "🤝 **Əlaqə**",
  dim_contribution: "🛠️ **Töhfə**",
  dim_consistency: "📆 **Müntəzəmlik**",
  dim_curiosity: "🔭 **Müxtəliflik**",
  fact_replies: "yazdığın cavab: **{count}**",
  fact_voiceMinutes: "səsli kanalda dəqiqə: **{count}**",
  fact_newcomerReplies: "yeni üzvə cavab: **{count}**",
  fact_thanksReceived: "aldığın təşəkkür: **{count}**",
  fact_dailyAnswers: "günün sualına cavab: **{count}**",
  fact_activeDays: "aktiv gün: **{count}**",
  fact_longestRun: "dalbadal ən çox gün: **{count}**",
  fact_extraChannels: "eyni gündə başqa kanala keçid: **{count}**",
  fact_questsCompleted: "bitirdiyin tapşırıq: **{count}**",

  enjoy_title: "🧭 Nəyi seçmisən, nə edirsən",
  enjoy_helper:
    "`/quiz` cavablarında kömək etməyi seçmisən. Burada yazdığın cavab: **{replies}**, onlardan yeni üzvə: **{newcomerReplies}**.",
  enjoy_connector:
    "`/quiz` cavablarında insanlarla söhbəti seçmisən. Burada yazdığın cavab: **{replies}**, səsli kanalda dəqiqə: **{voiceMinutes}**.",
  enjoy_achiever:
    "`/quiz` cavablarında aydın hədəfi seçmisən. Burada bitirdiyin tapşırıq: **{questsCompleted}**.",
  enjoy_explorer:
    "`/quiz` cavablarında yeni mövzuları seçmisən. Burada eyni gündə başqa kanala keçdiyin: **{extraChannels}** dəfə.",
  enjoy_yes: "Yəni sevdiyin şeyə burada yer tapırsan.",
  enjoy_no: "Yəni sevdiyin şey üçün burada hələ yer var.",

  step_title: "👣 Bir kiçik addım",
  last_step_title: "↩️ Keçən dəfəki addım",
  last_step: "“{step}”",
  last_step_skipped: "Alınmayıbsa, deməli sənlik deyildi. Aşağıda başqası var.",
  since: "O vaxtdan bəri {fact}",
  when_hint:
    "Nə vaxt edəcəyini indi seçsən, məsələn, “sabah nahardan sonra”, etmək asanlaşır.",
  target_waiting:
    "Buradan başla: <#{channel}> · [cavab gözləyən mesaj]({url}). Tam cavabı bilmirsənsə, dəqiqləşdirici bir sual yaz.",
  target_question: "Günün sualı: **{question}**",
  quiz_hint: "`/quiz` suallarına cavab versən, bu təklif sənə daha uyğun olar.",
  live_title: "🕘 Serverin ən canlı vaxtı",
  live_body:
    "**{from}–{to}**. Sualın varsa, o vaxt yaz: onu daha çox adam görür.",
  rest_title: "🌿 Ara vermək olar",
  rest_body:
    "Demək olar ki, hər gün buradasan. İstədiyin vaxt ara ver: seriya üçün həftədə bir gün bəsdir, səviyyən və xalların isə yerində qalır.",

  thin_title: "🔍 Hələ məlumat azdır",
  thin_body:
    "Son 28 gündə {days} aktiv günün var. İcmal ən azı {needed} aktiv gündən sonra bir şey deyir, ona görə indi rəqəm göstərmirəm.",

  step_connection:
    "Növbəti dəfə mesaja reaksiya vermək istəyəndə əvəzinə bir cümləlik cavab yaz (reply).",
  step_connection_helper:
    "Cavabsız qalan bir suala yaz. Həlli bilməsən, “bunu yoxlamısan?” da kömək edir.",
  step_connection_connector:
    "Çoxdan yazışmadığın bir üzvün mesajına cavab ver və bir sual əlavə et.",
  step_connection_achiever:
    "Bu həftə üçün bir hədəf: 3 fərqli üzvə cavab yaz (reply).",
  step_connection_explorer:
    "Maraqlı link paylaşan üzvdən onu harada tapdığını soruş.",

  step_contribution:
    "Günün sualına bir cümlə ilə cavab ver. Öz təcrübəndən bir misal bəs edir.",
  step_contribution_helper: "Yeni üzvlərdən birinin ilk mesajına cavab yaz.",
  step_contribution_connector:
    "Kiminsə sualını görəndə cavabında bu mövzunu bilən başqa üzvü də çağır.",
  step_contribution_achiever:
    "Bir sualı axıra qədər apar: cavab yaz, sonra işləyib-işləmədiyini soruş.",
  step_contribution_explorer:
    "Bu həftə öyrəndiyin bir şeyi günün sualına cavabında misal çək.",

  step_consistency:
    "Həftədə iki gün seç və həmin günlər bir mesaj yaz. Hər gün gəlmək lazım deyil.",
  step_consistency_helper:
    "Həftədə iki dəfə 5 dəqiqə ayır və yalnız cavabsız suallara bax.",
  step_consistency_connector:
    "Bir üzvlə həftəlik vaxt təyin et, məsələn, çərşənbə günü 15 dəqiqəlik səsli söhbət.",
  step_consistency_achiever:
    "Həftədə iki gün üçün bir tapşırıq hədəfi qoy. Qalan günləri planlaşdırma.",
  step_consistency_explorer:
    "Həftədə iki dəfə bir kanalı oxu və orada bir sual ver.",

  step_curiosity: "Adətən yazmadığın bir kanalda bir mesaj yaz.",
  step_curiosity_helper:
    "Bildiyin mövzudan kənar bir kanalda cavabsız qalan suala bax.",
  step_curiosity_connector:
    "Tanıdığın bir üzvün yazdığı, sənin isə yazmadığın kanalda söhbətə qoşul.",
  step_curiosity_achiever:
    "Bugünkü tapşırıqlardan adətən ötürdüyün növü seç və yalnız onu bitir.",
  step_curiosity_explorer:
    "Kanal siyahısında ən az tanıdığını aç və orada bir sual ver.",

  step_balanced:
    "Bu həftə bir sualı sən götür və axıra qədər apar. Sual yoxdursa, bu həftə öyrəndiyin bir şeyi bir cümlə ilə paylaş.",

  start: "Günün sualına bir cümlə ilə cavab ver. Başlamaq üçün bu bəs edir.",
  start_helper: "Bir kanal aç, cavabsız qalan bir suala qısa cavab yaz.",
  start_connector: "Özünü bir cümlə ilə təqdim et və başqasına bir sual ver.",
  start_achiever: "Bu gün yalnız bir tapşırığı bitir, ən asanını seç.",
  start_explorer:
    "Bu yaxınlarda tapdığın bir linki paylaş və niyə maraqlı olduğunu yaz.",

  ai_button: "AI ilə qısa şərh",
  ai_note: "AI düyməsi yalnız bu sayları göndərir, adını və ID-ni yox.",
  ai_title: "💬 Qısa şərh",
  ai_footer:
    "AI-yə yalnız icmaldakı saylar göndərilib, adın və ID-n yox. Səhv edə bilər və sənə qiymət vermir.",
  ai_cooldown:
    "Şərh saatda bir dəfə hazırlanır. {minutes} dəqiqə sonra yenə bas.",
  ai_down:
    "AI hazırda cavab vermir. İcmalındakı saylar və addım olduğu kimi qalır. Bir saat sonra yenə yoxla.",
};

const en: Record<keyof typeof az, string> = {
  consent_title: "🔍 Your activity summary",
  consent_body: [
    "This summary shows what you did in the last 28 days and suggests one small step. It compares you only with **your own** previous 28 days and your `/quiz` result, never with other members.",
    "**What is analysed:** how many active days, replies, thanks received, voice minutes, channels, daily question answers and completed quests you have. The text of your messages and who you reply to are not stored. The last step suggested is remembered, so that you can see what came of it.",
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
  versus: "In brackets: your own previous 28 days.",
  no_comparison:
    "There is not enough data for your previous 28 days, so there is no comparison yet.",
  before: "(before: {count})",

  dim_connection: "🤝 **Connection**",
  dim_contribution: "🛠️ **Contribution**",
  dim_consistency: "📆 **Consistency**",
  dim_curiosity: "🔭 **Variety**",
  fact_replies: "replies written: **{count}**",
  fact_voiceMinutes: "minutes in voice: **{count}**",
  fact_newcomerReplies: "replies to newcomers: **{count}**",
  fact_thanksReceived: "thanks received: **{count}**",
  fact_dailyAnswers: "daily questions answered: **{count}**",
  fact_activeDays: "active days: **{count}**",
  fact_longestRun: "most days in a row: **{count}**",
  fact_extraChannels: "moves to another channel the same day: **{count}**",
  fact_questsCompleted: "quests finished: **{count}**",

  enjoy_title: "🧭 What you chose and what you do",
  enjoy_helper:
    "In `/quiz` you chose helping. Replies you wrote here: **{replies}**, of those to newcomers: **{newcomerReplies}**.",
  enjoy_connector:
    "In `/quiz` you chose talking with people. Replies you wrote here: **{replies}**, minutes in voice: **{voiceMinutes}**.",
  enjoy_achiever:
    "In `/quiz` you chose clear goals. Quests you finished here: **{questsCompleted}**.",
  enjoy_explorer:
    "In `/quiz` you chose new topics. Moves to another channel the same day: **{extraChannels}**.",
  enjoy_yes: "So you find room here for what you enjoy.",
  enjoy_no: "So there is still room here for what you enjoy.",

  step_title: "👣 One small step",
  last_step_title: "↩️ The step from last time",
  last_step: "“{step}”",
  last_step_skipped:
    "If it did not happen, it was not the right one for you. There is another below.",
  since: "Since then: {fact}",
  when_hint:
    "It gets easier if you choose now when to do it, such as “tomorrow after lunch”.",
  target_waiting:
    "Start here: <#{channel}> · [a message waiting for an answer]({url}). If you don't know the full answer, ask a question that narrows it down.",
  target_question: "Today's question: **{question}**",
  quiz_hint: "Take `/quiz` and this suggestion will fit you better.",
  live_title: "🕘 When the server is liveliest",
  live_body:
    "**{from}–{to}**. If you have a question, post it then: more people see it.",
  rest_title: "🌿 A break is fine",
  rest_body:
    "You are here almost every day. Take a break whenever you like: one day a week keeps your streak, and your level and points stay.",

  thin_title: "🔍 Not enough data yet",
  thin_body:
    "Active days in the last 28: {days}. The summary starts to mean something from {needed} active days, so I am not showing numbers now.",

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

  step_balanced:
    "This week, take one question and see it through to the end. If there is none, share one thing you learned this week in a sentence.",

  start: "Answer the daily question in one sentence. That is enough to start.",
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
    "The AI got only the counts in your summary, not your name or ID. It can be wrong and does not judge you.",
  ai_cooldown: "A comment is available once an hour. Minutes left: {minutes}.",
  ai_down:
    "The AI is not answering right now. The counts and the step in your summary stay as they are. Try again in an hour.",
};

export const tInsights = createTranslator({ az, en });

export type InsightsKey = keyof typeof az;
