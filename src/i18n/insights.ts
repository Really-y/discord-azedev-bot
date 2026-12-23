import { createTranslator } from "./translate.js";

const az = {
  consent_title: "🔍 Fəaliyyət icmalın",
  consent_body: [
    "Bu icmal son 28 gününü **öz** əvvəlki 28 gününlə müqayisə edir. Başqa üzvlərlə müqayisə yoxdur.",
    "**Nəyə baxılır:** aktiv günlərinin, mesajlarının, cavablarının (reply), cavab yazdığın üzvlərin, aldığın təşəkkürlərin, səsli kanal dəqiqələrinin, yazdığın kanalların, günün sualına cavablarının və tamamladığın tapşırıqların sayına. Mesajlarının mətni və kimə cavab yazdığın saxlanmır.",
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
    "Bot artıq sənin üçün icmal hazırlamır. Gündəlik saylar tapşırıqlar və seriya üçün qalır. Fikrini dəyişsən, `/insights` yaz.",

  report_title: "🔍 Son 28 günün",
  report_intro: "Yalnız sən görürsən. Hər göstərici 0-dan 100-ə qədərdir.",
  versus: "Oxlar öz əvvəlki 28 gününlə müqayisəni göstərir.",
  no_comparison:
    "Əvvəlki 28 gün üçün kifayət qədər məlumat yoxdur, ona görə müqayisə hələ göstərilmir.",
  trend_up: "↗ +{change}",
  trend_down: "↘ {change}",
  trend_same: "→ təxminən eyni",

  dim_connection: "🤝 Əlaqə",
  dim_contribution: "🛠️ Töhfə",
  dim_consistency: "📆 Müntəzəmlik",
  dim_curiosity: "🔭 Maraq",
  facts_connection:
    "Cavab: {replies} · səsli kanal: {voiceMinutes} dəq · yeni üzvə cavab: {newcomerReplies}",
  facts_contribution:
    "Aldığın təşəkkür: {thanksReceived} · cavab: {replies} · günün sualı: {dailyAnswers}",
  facts_consistency:
    "Aktiv gün: {activeDays}/28 · dalbadal ən çox: {longestRun} gün",
  facts_curiosity:
    "Əlavə kanallarda: {extraChannels} dəfə · günün sualı: {dailyAnswers} · tapşırıq növü: {questKinds}",

  strongest: "Ən yüksək göstəricin: **{dimension}**",
  weekday: "Ən çox yazdığın gün: **{day}**",
  weekday_0: "bazar ertəsi",
  weekday_1: "çərşənbə axşamı",
  weekday_2: "çərşənbə",
  weekday_3: "cümə axşamı",
  weekday_4: "cümə",
  weekday_5: "şənbə",
  weekday_6: "bazar",

  step_title: "Bir kiçik addım",
  quiz_hint: "`/quiz` suallarına cavab versən, bu təklif sənə daha uyğun olar.",
  rest_title: "Ara vermək olar",
  rest_with_freezes:
    "Demək olar ki, hər gün buradasan. Bir gün gəlməsən, seriyan qalır: səndə {freezes} qoruyucu var və avtomatik işə düşür.",
  rest_without_freezes:
    "Demək olar ki, hər gün buradasan. Hazırda qoruyucun yoxdur, amma ara versən də, səviyyən, AzC xalların və rekordun yerində qalır. Seriyanın hər 7 günündə bir qoruyucu qazanılır və buraxdığın günü avtomatik bağlayır.",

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
    "Dörd göstəricinin hamısı yüksəkdir, əlavə heç nəyə ehtiyac yoxdur. İstəsən, ara ver və ya bir yeni üzvə bələdçilik et.",

  start: "Günün sualına bir cümlə ilə cavab ver. Başlamaq üçün bu bəs edir.",
  start_helper: "Bir kanal aç, cavabsız qalan bir suala qısa cavab yaz.",
  start_connector: "Özünü bir cümlə ilə təqdim et və başqasına bir sual ver.",
  start_achiever: "Bu gün yalnız bir tapşırığı bitir, ən asanını seç.",
  start_explorer:
    "Bu yaxınlarda tapdığın bir linki paylaş və niyə maraqlı olduğunu yaz.",

  ai_button: "AI ilə qısa şərh",
  ai_note:
    "AI düyməsi yalnız bu dörd rəqəmi və dəyişmələrini göndərir, adını və ID-ni yox.",
  ai_title: "💬 Qısa şərh",
  ai_footer:
    "Bunu AI yalnız rəqəmlərə baxıb yazıb, səhv edə bilər. Bu, sənə verilən qiymət deyil.",
  ai_cooldown: "Şərh saatda bir dəfə hazırlanır. {minutes} dəqiqə sonra yenə bas.",
  fallback:
    "Son 28 gündə ən yüksək göstəricin {strongest} ({high}), ən aşağısı {lowest} ({low}) olub. Bu fərqin özü nə yaxşıdır, nə pis, sadəcə vaxtının nəyə getdiyini göstərir. Dəyişmək istəsən, icmaldakı bir kiçik addım kifayətdir.",
  fallback_even:
    "Dörd göstəricin bir-birinə yaxındır: {low} ilə {high} arasında. Yəni iştirakın bir istiqamətə yığılmayıb. Nəyisə dəyişmək məcburi deyil, istəsən, icmaldakı bir kiçik addımdan başla.",
};

const en: Record<keyof typeof az, string> = {
  consent_title: "🔍 Your activity summary",
  consent_body: [
    "This summary compares your last 28 days with **your own** previous 28 days. It never compares you with other members.",
    "**What is analysed:** how many active days, messages, replies, people you replied to, thanks received, voice minutes, channels, daily question answers and completed quests you have. The text of your messages and who you reply to are not stored.",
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
  report_intro: "Only you can see this. Each score runs from 0 to 100.",
  versus: "Arrows compare with your own previous 28 days.",
  no_comparison:
    "There is not enough data for your previous 28 days, so there is no comparison yet.",
  trend_up: "↗ +{change}",
  trend_down: "↘ {change}",
  trend_same: "→ about the same",

  dim_connection: "🤝 Connection",
  dim_contribution: "🛠️ Contribution",
  dim_consistency: "📆 Consistency",
  dim_curiosity: "🔭 Curiosity",
  facts_connection:
    "Replies: {replies} · voice: {voiceMinutes} min · replies to newcomers: {newcomerReplies}",
  facts_contribution:
    "Thanks received: {thanksReceived} · replies: {replies} · daily question: {dailyAnswers}",
  facts_consistency:
    "Active days: {activeDays}/28 · longest run: {longestRun}",
  facts_curiosity:
    "Extra channels: {extraChannels} · daily question: {dailyAnswers} · kinds of quest: {questKinds}",

  strongest: "Highest score: **{dimension}**",
  weekday: "You write most on: **{day}**",
  weekday_0: "Monday",
  weekday_1: "Tuesday",
  weekday_2: "Wednesday",
  weekday_3: "Thursday",
  weekday_4: "Friday",
  weekday_5: "Saturday",
  weekday_6: "Sunday",

  step_title: "One small step",
  quiz_hint: "Take `/quiz` and this suggestion will fit you better.",
  rest_title: "A break is fine",
  rest_with_freezes:
    "You are here almost every day. Skipping one costs nothing: you have {freezes} streak freeze(s), and they work automatically.",
  rest_without_freezes:
    "You are here almost every day. You have no streak freeze right now, but if you take a break, your level, AzC points and record all stay. Every 7 days of a streak earn a freeze, which covers a missed day automatically.",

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
    "All four scores are high, so there is nothing to add. Take a break, or show a new member around if you feel like it.",

  start: "Answer the daily question in one sentence. That is enough to start.",
  start_helper: "Open a channel and write a short reply to an unanswered question.",
  start_connector: "Introduce yourself in one sentence and ask someone a question.",
  start_achiever: "Finish just one quest today, the easiest one.",
  start_explorer: "Share a link you found recently and say why it is interesting.",

  ai_button: "Short AI comment",
  ai_note:
    "The AI button sends only these four numbers and their changes, not your name or ID.",
  ai_title: "💬 Short comment",
  ai_footer: "Written by AI from the numbers alone, so it can be wrong. It does not assess you as a person.",
  ai_cooldown: "A comment is available once an hour. Minutes left: {minutes}.",
  fallback:
    "Over the last 28 days your highest score was {strongest} ({high}) and the lowest was {lowest} ({low}). The gap is neither good nor bad, it only shows where your time went. If you want to change it, the one small step in your summary is enough.",
  fallback_even:
    "Your four scores are close together, between {low} and {high}. Your activity is not gathered in one direction. You don't have to change anything, but if you want to, start with the one small step in your summary.",
};

export const tInsights = createTranslator({ az, en });

export type InsightsKey = keyof typeof az;
