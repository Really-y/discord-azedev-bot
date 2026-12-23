import type { MotivationType } from "../domain/motivation.js";
import { createTranslator } from "./translate.js";

const az = {
  intro_title: "🧭 Burada necə iştirak etmək sənə uyğundur?",
  intro_body: [
    "6 qısa vəziyyət, hər birində 4 variant. Təxminən bir dəqiqə çəkir. Düzgün cavab yoxdur, sənə ən yaxın olanı seç.",
    "**Nəticə nəyi dəyişir:** gündəlik tapşırıqların seçdiyin iştirak üsuluna daha çox uyğunlaşır.",
    "**Nə saxlanır:** cavabların yox, yalnız yekun nəticə, o da sonda özün “Nəticəni göstər və saxla” düyməsini basanda. Bu düymə razılığın sayılır. Nəticəni sonra silə bilərsən.",
  ].join("\n\n"),
  intro_current:
    "Bu, saxladığın nəticədir. Gündəlik tapşırıqların buna uyğunlaşır.",
  start: "Başla",
  back: "Geri",
  progress: "Sual {number}/{total}",
  review_title: "Hazırdır",
  review_body:
    "Bütün suallara cavab verdin. Düyməni bassan, nəticə göstəriləcək və tapşırıqlarını uyğunlaşdırmaq üçün saxlanacaq.",
  submit: "Nəticəni göstər və saxla",
  result_title: "{emoji} {type}",
  secondary: "Buna yaxın ikinci üsulun: **{emoji} {type}**",
  counts: "Cavabların: {counts}",
  ways_title: "Bunları burada sınaya bilərsən",
  changes_title: "Nə dəyişir",
  changes_body:
    "Gündəlik tapşırıqlarda bu üsula uyğun olanlar daha tez-tez çıxacaq. Qalanları da görəcəksən. Bugünkü tapşırıqlar artıq verilibsə, dəyişiklik sabahdan görünəcək.",
  not_saved:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə nəticə saxlanmadı və tapşırıqların dəyişmir.",
  disclaimer:
    "Bu, 6 cavabının xülasəsidir. Şəxsiyyət testi və ya psixoloji qiymətləndirmə deyil.",
  share: "Kanalda paylaş",
  shared: "✅ Nəticə kanalda paylaşıldı.",
  share_failed:
    "Bu kanala yaza bilmədim. Botun burada mesaj yazmaq icazəsi olmaya bilər.",
  already_shared: "Bu nəticəni artıq paylaşmısan.",
  delete: "Nəticəni sil",
  deleted_title: "Nəticə silindi",
  deleted_body:
    "Tapşırıqların artıq heç bir iştirak üsuluna üstünlük vermir. İstədiyin vaxt `/quiz` ilə yenidən keçə bilərsən.",
  retake: "Yenidən keç",
  stale: "Bu düymə köhnəlib. `/quiz` yazıb yenisini aç.",
  public_body:
    "{user} öz cavablarına görə: **{emoji} {type}**\n{line}\n\nÖzünkünə bax: `/quiz`",
  public_footer: "6 cavabın xülasəsidir, şəxsiyyət testi deyil.",

  type_helper: "Kömək edən",
  type_connector: "Əlaqə quran",
  type_achiever: "Hədəf qoyan",
  type_explorer: "Kəşf edən",

  line_helper: "Ən çox kiminsə probleminə qoşulanda aktiv olur.",
  line_connector: "Ən çox tanış adamlarla söhbət olanda aktiv olur.",
  line_achiever: "Ən çox aydın hədəf olanda aktiv olur.",
  line_explorer: "Ən çox yeni mövzu çıxanda aktiv olur.",

  about_helper:
    "Cavablarında ən çox kiminsə probleminə qoşulmaq var. Vaxtının kiməsə fayda verdiyini görmək istəyirsən, məqsədsiz söhbət isə səni az çəkir. Hər suala cavab vermək sənin borcun deyil: öz işin yarımçıq qalırsa, sualı başqasına saxla.",
  about_connector:
    "Cavablarında mövzudan çox, orada kimin olması ön plana çıxır. Tanış adlar görəndə yazırsan, adamsız texniki kanal isə tez darıxdırır. Söhbət uzananda əsas sual itə bilər, bəzən onu yada salmaq lazım gəlir.",
  about_achiever:
    "Cavablarında aydın hədəf və görünən irəliləyiş var. Nəyin bitdiyini görəndə davam edirsən, nəticəsi bilinməyən müzakirə isə vaxt itkisi kimi görünə bilər. Rəqəm yalnız işarədir: bəzən ən faydalı mesaj heç bir tapşırığa düşmür.",
  about_explorer:
    "Cavablarında yeni mövzu və “bu necə işləyir?” sualı ön plana çıxır. Tanımadığın bir şey görəndə qoşulursan, təkrarlanan söhbətdə isə marağın azalır. Yeni mövzu çox olanda bəzisi yarımçıq qala bilər, ona görə tapdığını qısa yazmaq həm sənə, həm başqalarına lazım olur.",

  ways_helper: [
    "`/preferences` ilə bildiyin mövzuları seç: cavabsız qalan suallar sənə çatsın. Tam həlli bilməsən, ilk nəyi yoxlamalı olduğunu göstər.",
    "Yeni üzvün ilk mesajına cavab ver və nə üzərində işlədiyini soruş.",
    "Problem həll olunanda səbəbi bir cümlə ilə yaz ki, sonra axtaran da tapsın.",
  ].join("\n"),
  ways_connector: [
    "Coffee Roulette-ə qoşul və həmsöhbətinə 15 dəqiqəlik söhbət üçün vaxt təklif et.",
    "Eyni mövzu ilə məşğul olan iki üzvü bir mesajda tanış et.",
    "Səsli kanala gir və mövzunu əvvəlcədən yaz ki, qoşulmaq asan olsun.",
  ].join("\n"),
  ways_achiever: [
    "Bazar ertəsi bir cümlə yaz: “Bu həftə nəyi bitirirəm”. Cümə günü nəticəni əlavə et.",
    "Günün üç tapşırığından birini seç və onu bitir. Üçü də məcburi deyil.",
    "Bir sualı axıra qədər apar: cavab yaz, sonra işləyib-işləmədiyini soruş.",
  ].join("\n"),
  ways_explorer: [
    "Heç yazmadığın bir kanalda bir sual ver.",
    "Tapdığın linki paylaşanda bir cümlə əlavə et: niyə baxmağa dəyər.",
    "Günün sualına öz sınadığın bir şeylə cavab ver, alınmayanı da yaz.",
  ].join("\n"),

  q1: "Həftəsonu serveri açırsan. İlk nəyə baxırsan?",
  q1_helper: "Cavabsız qalan sual varmı",
  q1_connector: "Kim buradadır və söhbət harada gedir",
  q1_achiever: "Tapşırıqlarım və seriyam nə vəziyyətdədir",
  q1_explorer: "Kimsə yeni alət və ya maraqlı link atıbmı",

  q2: "Kimsə yazır: “Kodum işləmir, iki saatdır səbəbini tapmıram”. Sən nə edirsən?",
  q2_helper: "Kodu göndərməsini istəyirəm, birlikdə baxırıq",
  q2_connector: "Bu mövzunu bilən üzvü çağırıram, tanış olsunlar",
  q2_achiever: "Özümə vaxt qoyub xətanı tapmağa çalışıram",
  q2_explorer: "Xətanın özü maraqlıdır, niyə yarandığını araşdırıram",

  q3: "Hakaton komandasındasan. Hansı işi özün götürürsən?",
  q3_helper: "Kim ilişib qalsa, ona qoşulmağı",
  q3_connector: "Hamının danışmasını və bir-birini eşitməsini təmin etməyi",
  q3_achiever: "Vaxt planını: demo saatında hər şey işləməlidir",
  q3_explorer: "Komandada heç kimin işlətmədiyi API-ni sınamağı",

  q4: "Layihəni bitirdin. Ən çox nə xoşuna gəlir?",
  q4_helper: "Kiminsə işini yüngülləşdirməsi",
  q4_connector: "Onu kimlərlə birlikdə qurmağım",
  q4_achiever: "Planladığım hər bəndin tamamlanması",
  q4_explorer: "Yolda öyrəndiyim gözlənilməz şeylər",

  q5: "Serverdə yalnız bir kanal qala bilər. Hansını saxlayarsan?",
  q5_helper: "Sual-cavab kanalını",
  q5_connector: "Sərbəst söhbət kanalını",
  q5_achiever: "“Bu həftə nə bitirdim” kanalını",
  q5_explorer: "Link və yeni texnologiya kanalını",

  q6: "Bu həftə server üçün bir saatın olsaydı, onu necə keçirərdin?",
  q6_helper: "Yeni başlayana ilişdiyi yeri izah edərdim",
  q6_connector: "Az tanıdığım bir üzvlə səsli danışardım",
  q6_achiever: "Özümə bir hədəf qoyub onu bitirərdim",
  q6_explorer: "Heç açmadığım kanalları oxuyub sual verərdim",
};

const en: Record<keyof typeof az, string> = {
  intro_title: "🧭 How do you like to take part here?",
  intro_body: [
    "6 short situations with 4 options each. It takes about a minute. There are no right answers, pick the one closest to you.",
    "**What the result changes:** your daily quests lean towards the way of taking part you chose.",
    "**What is stored:** not your answers, only the final result, and only when you press “Show and save my result” at the end. That button counts as your consent. You can delete the result later.",
  ].join("\n\n"),
  intro_current:
    "This is your saved result. Your daily quests lean towards it.",
  start: "Start",
  back: "Back",
  progress: "Question {number}/{total}",
  review_title: "All done",
  review_body:
    "You answered every question. The button shows your result and saves it so your quests can adapt.",
  submit: "Show and save my result",
  result_title: "{emoji} {type}",
  secondary: "Close second: **{emoji} {type}**",
  counts: "Your answers: {counts}",
  ways_title: "Things to try here",
  changes_title: "What changes",
  changes_body:
    "Daily quests that fit this will come up more often. You will still see the others. If today's quests were already assigned, the change shows from tomorrow.",
  not_saved:
    "You turned activity recording off, so the result was not saved and your quests stay the same.",
  disclaimer:
    "This is a summary of your 6 answers. It is not a personality test or a psychological assessment.",
  share: "Share in channel",
  shared: "✅ Your result was shared in the channel.",
  share_failed:
    "I could not post in this channel. The bot may not have permission to write here.",
  already_shared: "You already shared this result.",
  delete: "Delete my result",
  deleted_title: "Result deleted",
  deleted_body:
    "Your quests no longer lean towards any way of taking part. You can retake it with `/quiz` whenever you like.",
  retake: "Retake",
  stale: "This button is out of date. Type `/quiz` to open a new one.",
  public_body:
    "{user}, by their own answers: **{emoji} {type}**\n{line}\n\nFind yours with `/quiz`",
  public_footer: "A summary of 6 answers, not a personality test.",

  type_helper: "Helper",
  type_connector: "Connector",
  type_achiever: "Goal-setter",
  type_explorer: "Explorer",

  line_helper: "Most active when there is someone's problem to join in on.",
  line_connector: "Most active when familiar people are talking.",
  line_achiever: "Most active when there is a clear goal.",
  line_explorer: "Most active when a new topic comes up.",

  about_helper:
    "Your answers lean towards joining in on someone's problem. You want to see that your time was useful, and aimless chat holds you less. Answering every question is not your job: if your own work is slipping, leave one for somebody else.",
  about_connector:
    "In your answers, who is there matters more than the topic. You write when you see familiar names, and a technical channel with nobody in it gets dull fast. Long chats can lose the original question, so it sometimes needs bringing back.",
  about_achiever:
    "Your answers lean towards clear goals and visible progress. You keep going when you can see what is finished, and a discussion with no outcome can feel like lost time. Numbers are only a marker: sometimes the most useful message counts towards no quest at all.",
  about_explorer:
    "Your answers lean towards new topics and “how does this work?”. You join when you see something unfamiliar, and repeated conversations lose you. With many new topics some can stay unfinished, so a short note about what you found helps both you and others.",

  ways_helper: [
    "Pick the topics you know in `/preferences`, so unanswered questions reach you. If you don't know the full answer, say what to check first.",
    "Reply to a new member's first message and ask what they are working on.",
    "When a problem is solved, write the cause in one sentence so the next person can find it.",
  ].join("\n"),
  ways_connector: [
    "Join Coffee Roulette and offer your partner a time for a 15-minute chat.",
    "Introduce two members who are working on the same thing, in one message.",
    "Join a voice channel and post the topic first, so it is easy for others to drop in.",
  ].join("\n"),
  ways_achiever: [
    "On Monday write one sentence: “This week I will finish…”. Add the outcome on Friday.",
    "Pick one of today's three quests and finish it. You don't need all three.",
    "Take one question all the way: reply, then ask whether it worked.",
  ].join("\n"),
  ways_explorer: [
    "Ask one question in a channel you have never written in.",
    "When you share a link, add one sentence on why it is worth opening.",
    "Answer the daily question with something you tried, including what did not work.",
  ].join("\n"),

  q1: "It's the weekend and you open the server. What do you look at first?",
  q1_helper: "Whether any question is still unanswered",
  q1_connector: "Who is around and where people are talking",
  q1_achiever: "How my quests and streak are doing",
  q1_explorer: "Whether someone posted a new tool or link",

  q2: "Someone writes: “My code is broken and I've been stuck for two hours.” What do you do?",
  q2_helper: "Ask for the code so we can look at it together",
  q2_connector: "Call in a member who knows this, so they can meet",
  q2_achiever: "Set myself a time limit and try to find the bug",
  q2_explorer: "The bug itself is interesting, I look into why it happens",

  q3: "You're in a hackathon team. Which job do you take on yourself?",
  q3_helper: "Joining whoever gets stuck",
  q3_connector: "Making sure everyone talks and gets heard",
  q3_achiever: "The schedule: everything must work at demo time",
  q3_explorer: "Trying the API nobody on the team has used",

  q4: "You finished a project. What do you enjoy most?",
  q4_helper: "That it makes somebody's work easier",
  q4_connector: "The people I built it with",
  q4_achiever: "Every item I planned is done",
  q4_explorer: "The unexpected things I learned on the way",

  q5: "Only one channel can stay on the server. Which one do you keep?",
  q5_helper: "Questions and answers",
  q5_connector: "Casual chat",
  q5_achiever: "“What I finished this week”",
  q5_explorer: "Links and new technology",

  q6: "If you had one hour for the server this week, how would you spend it?",
  q6_helper: "Explaining to a beginner where they got stuck",
  q6_connector: "Talking by voice with a member I barely know",
  q6_achiever: "Setting myself one goal and finishing it",
  q6_explorer: "Reading channels I never open and asking a question",
};

export const tQuiz = createTranslator({ az, en });

export type QuizKey = keyof typeof az;

export const MOTIVATION_EMOJI: Record<MotivationType, string> = {
  helper: "🛠️",
  connector: "🤝",
  achiever: "🎯",
  explorer: "🔭",
};
