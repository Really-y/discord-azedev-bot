import { createTranslator } from "./translate.js";
import type { Lang } from "./translate.js";

const az = {
  title: "📅 Günün sualı",
  how_title: "Necə qoşulum?",
  how_thread:
    "“Cavab yaz” düyməsini bas və ya aşağıdakı mövzuda (thread) yaz. Bir cümlə də kifayətdir.\nİlk cavabına görə: +{points} AzC, +{xp} XP",
  how_channel:
    "“Cavab yaz” düyməsini bas və ya bu mesaja cavab (reply) yaz. Bir cümlə də kifayətdir.\nİlk cavabına görə: +{points} AzC, +{xp} XP",
  how_view:
    "“Cavab yaz” düyməsini bas. Bir cümlə də kifayətdir.\nİlk cavabına görə: +{points} AzC, +{xp} XP",
  button_answer: "Cavab yaz",
  button_ping: "Bildirişi aç/söndür",
  button_open: "Suala keç",
  modal_title: "Günün sualı",
  modal_label: "Cavabın",
  answer_title: "💬 Cavab",
  answered_title: "Cavabın paylaşıldı",
  answered_where: "Cavabın burada: {channel}",
  answered_reward: "+{points} AzC, +{xp} XP",
  answered_already:
    "Bu suala görə xalını artıq almısan, amma yeni fikir yazmaq həmişə olar.",
  answered_closed:
    "Bu sual köhnə olduğu üçün xal yazılmır. Bugünkü sual: `/daily view`",
  answered_untracked:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə xal yazılmadı.",
  answered_fellow:
    "💬 Başqa bir cavab: {user}, [bax]({url}). Maraqlıdırsa, ona bir sual ver.",
  answered_first:
    "İlk cavab səninkidir. Kimsə ona cavab yazsa, bildiriş alacaqsan.",
  too_short_title: "Cavab çox qısadır",
  too_short_body: "Ən azı {min} simvol yaz.",
  gone_title: "Sual tapılmadı",
  gone_body: "Bu sual dəyişdirilib. Bugünkü sual: `/daily view`",
  closed_title: "Bu sual bağlanıb",
  closed_body: "Bugünkü suala `/daily view` ilə cavab verə bilərsən.",
  answer_failed_title: "Cavab göndərilmədi",
  answer_failed_body:
    "Bot cavabı sualın altında paylaşa bilmədi. Bu mətni kopyala və birbaşa orada yaz. Alınmasa, adminə xəbər ver:\n\n{answer}",
  refused_gone:
    "Sən yazarkən bu sual dəyişdirilib. Yeni suala `/daily view` ilə baxa bilərsən. Mətnin:\n\n{answer}",
  refused_old:
    "Bu sual bağlanıb. Bugünkü suala `/daily view` ilə cavab verə bilərsən. Mətnin:\n\n{answer}",
  refused_muted:
    "Bu kanalda yazmaq icazən yoxdur, ona görə cavabı paylaşa bilmirəm. Mətnin:\n\n{answer}",
  refused_wordless:
    "Yalnız link və ya işarələrlə müzakirə başlamır. Bir neçə söz də əlavə et. Mətnin:\n\n{answer}",
  refused_limit:
    "Bu suala düymə ilə artıq bir neçə cavab yazmısan. Davamını birbaşa sualın altında yaz. Mətnin:\n\n{answer}",
  none_title: "Hələ sual yoxdur",
  none_body: "Bugünkü sual hələ paylaşılmayıb. Yeni sualın vaxtı: **{time}**.",
  none_channel: "Günün sualı bu serverdə hələ açılmayıb.",
  no_permission_title: "İcazə yoxdur",
  no_permission_body: "Günün sualını yalnız adminlər dəyişə bilər.",
  trigger_posted_title: "Sual paylaşıldı",
  trigger_has_answers_title: "Sual dəyişdirilmədi",
  trigger_has_answers_body:
    "Üzvlər bugünkü suala artıq cavab verib. Sualı dəyişsəm, onların cavabları mənasını itirər.",
  trigger_no_channel_title: "Kanal tapılmadı",
  trigger_no_channel_body:
    "Günün sualı üçün kanal seçilməyib və ya bot orada yaza bilmir. `/ayar view` səbəbi göstərir, kanalı `/ayar channel` ilə seç.",
  trigger_failed_title: "Sual paylaşılmadı",
  trigger_failed_body:
    "Botun {channel} kanalında mesaj və embed göndərmək icazəsini yoxla.",
  ping_none_title: "Bildiriş rolu yoxdur",
  ping_none_body: "Admin hələ bildiriş rolu seçməyib.",
  ping_on_title: "Bildirişlər açıldı",
  ping_on_body:
    "Yeni sual gələndə sənə bildiriş gələcək. Söndürmək üçün düyməni yenidən bas.",
  ping_off_title: "Bildirişlər söndürüldü",
  ping_off_body:
    "Günün sualı haqqında daha bildiriş almayacaqsan. Açmaq üçün düyməni yenidən bas.",
  ping_failed_title: "Rol dəyişmədi",
  ping_failed_body:
    "Botun bu rolu verməyə icazəsi çatmır. Adminə xəbər ver: botun rolu bildiriş rolundan yuxarıda olmalıdır.",
};

const en: Record<keyof typeof az, string> = {
  title: "📅 Question of the day",
  how_title: "How do I join in?",
  how_thread:
    "Press “Write an answer” or post in the thread below. One sentence is enough.\nFor your first answer: +{points} AzC, +{xp} XP",
  how_channel:
    "Press “Write an answer” or reply to this message. One sentence is enough.\nFor your first answer: +{points} AzC, +{xp} XP",
  how_view:
    "Press “Write an answer”. One sentence is enough.\nFor your first answer: +{points} AzC, +{xp} XP",
  button_answer: "Write an answer",
  button_ping: "Notifications on/off",
  button_open: "Go to the question",
  modal_title: "Question of the day",
  modal_label: "Your answer",
  answer_title: "💬 Answer",
  answered_title: "Your answer is posted",
  answered_where: "You can find your answer here: {channel}",
  answered_reward: "+{points} AzC, +{xp} XP",
  answered_already:
    "You already earned points for this question, but adding a thought is always welcome.",
  answered_closed:
    "This is an older question, so it no longer earns points. See today's question with `/daily view`",
  answered_untracked:
    "You turned activity recording off, so no points were added.",
  answered_fellow:
    "💬 Another answer: {user}, [have a look]({url}). If it interests you, ask them something.",
  answered_first:
    "Yours is the first answer. You will be told when someone replies to it.",
  too_short_title: "That answer is too short",
  too_short_body: "Write at least {min} characters.",
  gone_title: "Question not found",
  gone_body:
    "This question was replaced. See today's question with `/daily view`",
  closed_title: "This question is closed",
  closed_body: "Use `/daily view` to answer today's.",
  answer_failed_title: "Your answer was not posted",
  answer_failed_body:
    "The bot could not post your answer under the question. Copy this text and post it there yourself. If that fails too, let an admin know:\n\n{answer}",
  refused_gone:
    "This question was replaced while you were writing. See the new one with `/daily view`. Your text:\n\n{answer}",
  refused_old:
    "This question is closed. Use `/daily view` to answer today's. Your text:\n\n{answer}",
  refused_muted:
    "You aren't allowed to write in this channel, so I can't post your answer. Your text:\n\n{answer}",
  refused_wordless:
    "A link or symbols alone do not start a discussion. Add a few words. Your text:\n\n{answer}",
  refused_limit:
    "You've already posted several answers with the button. Continue directly under the question. Your text:\n\n{answer}",
  none_title: "No question yet",
  none_body:
    "Today's question has not been posted yet. New questions arrive at **{time}**.",
  none_channel: "The daily question is not set up on this server yet.",
  no_permission_title: "No permission",
  no_permission_body: "Only admins can change the question of the day.",
  trigger_posted_title: "Question posted",
  trigger_has_answers_title: "Question not replaced",
  trigger_has_answers_body:
    "Members have already answered today's question. Replacing it would leave their answers without context.",
  trigger_no_channel_title: "Channel not found",
  trigger_no_channel_body:
    "No channel is set for the daily question, or the bot cannot write there. `/ayar view` shows why, and `/ayar channel` sets the channel.",
  trigger_failed_title: "Question not posted",
  trigger_failed_body:
    "Check that the bot may send messages and embeds in {channel}.",
  ping_none_title: "No notification role",
  ping_none_body: "An admin has not chosen a notification role yet.",
  ping_on_title: "Notifications on",
  ping_on_body:
    "You will be notified when a new question arrives. Press the button again to turn this off.",
  ping_off_title: "Notifications off",
  ping_off_body:
    "You will no longer be notified about daily questions. Press the button again to turn this on.",
  ping_failed_title: "Role not changed",
  ping_failed_body:
    "The bot is not allowed to assign this role. Let an admin know: the bot's role must be above the notification role.",
};

export const tDaily = createTranslator({ az, en });

/** Used when no AI provider answers. `light` is for Friday to Sunday. */
export const FALLBACK_QUESTIONS: Record<
  Lang,
  { work: readonly string[]; light: readonly string[] }
> = {
  az: {
    work: [
      "Kod yazanda sürətlə keyfiyyət arasında seçim etməli olanda nəyə əsasən qərar verirsən?",
      "Yeni texnologiya öyrənəndə ən çətin mərhələ sənin üçün hansıdır?",
      "Son vaxtlar hansı alət və ya proqram gündəlik işini nəzərəçarpacaq dərəcədə asanlaşdırıb?",
      "Code review-da aldığın ən faydalı irad nə olub?",
      "Süni intellektə hansı işi rahat həvalə edirsən, hansını isə heç vaxt etməzsən?",
      "Komandada fikir ayrılığı yarananda son sözü kim deməlidir və niyə?",
      "İlk müştərini tapmaq üçün bu gün cəmi bir kanal seçə bilsəydin, hansını seçərdin?",
      "Startap üçün hansı daha təhlükəlidir: zəif məhsul, yoxsa zəif komanda?",
      "İş müsahibəsində sənə verilən ən yaxşı və ya ən qəribə sual hansı olub?",
      "Diplom, sertifikat, yoxsa real layihə: işə qəbulda hansı daha çox şey deyir?",
      "Uzaqdan işləmək, yoxsa ofis? Sənin üçün hansı daha məhsuldardır və niyə?",
      "Yarımçıq qalan layihəni nə vaxt davam etdirmək, nə vaxt dayandırmaq lazımdır?",
      "Fikrini dəyişdiyin bir texniki mövzu hansıdır? Əvvəl necə düşünürdün?",
      "İşə yeni başlayan proqramçıya bir vərdiş məsləhət görsəydin, bu nə olardı?",
      "Səncə, kiçik bazar üçün məhsul yaratmağın ən böyük üstünlüyü nədir?",
      "Diqqətini yayındıran şeylərlə necə mübarizə aparırsan? Səndə nə işləyir?",
    ],
    light: [
      "Tab, yoxsa space? Səbəbini bir cümlə ilə izah et.",
      "Rastlaşdığın ən gülməli və ya ən qəribə bug hansı olub?",
      "Bu həftənin kiçik uğuru nə oldu? Ən xırdası da sayılır.",
      "Yazdığın ilk proqram və ya sayt nə idi?",
      "Ekrandan uzaqda ən çox nə ilə məşğul olmağı sevirsən?",
      "Son vaxtlar bəyəndiyin bir film, kitab, oyun və ya podkast tövsiyə et.",
      "Harada daha yaxşı işləyirsən: evdə, kafedə, yoxsa kitabxanada?",
      "Həmişəlik yalnız bir proqramlaşdırma dili seçməli olsaydın, hansını seçərdin?",
      "Gecə işləyənlərdənsən, yoxsa səhər? Bu, vaxtla dəyişib?",
      "Uğursuz olan, amma sənə çox şey öyrədən bir cəhdin haqqında danış.",
      "Beş il əvvəlki özünə bir cümləlik məsləhət versəydin, nə deyərdin?",
      "Gələn həftə sınamaq istədiyin yeni bir şey varmı?",
    ],
  },
  en: {
    work: [
      "When you have to choose between speed and quality in code, what decides it for you?",
      "What is the hardest stage of learning a new technology for you?",
      "Which tool made your everyday work noticeably easier most recently?",
      "What is the most useful comment you ever got in a code review?",
      "Which task do you happily hand to AI, and which one would you never hand over?",
      "When a team disagrees, who should have the final say, and why?",
      "If you could use only one channel to find your first customer, which would it be?",
      "What is more dangerous for a startup: a weak product or a weak team?",
      "What is the best or strangest question you were asked in an interview?",
      "Degree, certificate or real project: which one tells you more when hiring?",
      "Remote or office? Which makes you more productive, and why?",
      "How do you know whether to continue an unfinished project or stop it?",
      "Which technical topic did you change your mind about? What did you think before?",
      "If you could recommend one habit to a new developer, what would it be?",
      "What is the biggest advantage of building a product for a small market?",
      "How do you deal with distractions? What works for you?",
    ],
    light: [
      "Tabs or spaces? Defend your choice in one sentence.",
      "What is the funniest or strangest bug you have come across?",
      "What was your small win this week? Tiny ones count too.",
      "What was the first program or website you made?",
      "What do you enjoy most away from the screen?",
      "Recommend one film, book, game or podcast you liked recently.",
      "Where do you work best: at home, in a café or in a library?",
      "If you could use only one programming language forever, which would you pick?",
      "Are you a night person or a morning person at work? Has that changed over time?",
      "Tell us about something that failed but taught you a lot.",
      "What one-sentence advice would you give yourself five years ago?",
      "Is there something new you want to try next week?",
    ],
  },
};
