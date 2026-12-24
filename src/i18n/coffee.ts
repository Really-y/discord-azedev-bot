import { createTranslator } from "./translate.js";
import type { Lang } from "./translate.js";

const az = {
  announce_title: "☕ Bu həftənin qəhvə cütləri",
  announce_body:
    "Cütlər 15-20 dəqiqə vaxt ayırıb tanış olur: yazışma, səsli söhbət və ya üz-üzə görüş, hansı rahatdırsa.\n\nSən də istəyirsənsə, “Qoşul” düyməsini bas: cütü olmayanlar üçün şənbə saat 12:00-da bir də seçim olur.",
  late_title: "☕ Bu həftəyə qoşulan yeni cütlər",
  late_body:
    "15-20 dəqiqə vaxt ayırıb tanış olun, necə rahatdırsa. Növbəti cütlər cümə günü seçilir.",
  invite_title: "☕ Hər cümə bir üzvlə tanışlıq",
  invite_body:
    "Coffee Roulette hər cümə iştirakçılardan təsadüfi cütlər seçir. Hər cüt üçün ayrıca gizli mövzu (thread) açılır və söhbətə başlamaq üçün 3 sual verilir. 15-20 dəqiqə kifayətdir: yazışma, zəng və ya üz-üzə görüş.\n\nYalnız özü qoşulanlar seçilir. Cütlər bu kanalda elan olunur, istədiyin vaxt çıxa bilərsən.",
  sitting_out:
    "{user}, bu həftə iştirakçıların sayı tək oldu, ona görə sənə həmsöhbət düşmədi. Sabah saat 12:00-a qədər kimsə qoşulsa, onunla cüt ola bilərsən. Alınmasa, gələn həftə birinci növbə sənindir.",
  sitting_out_late:
    "{user}, bu həftə iştirakçıların sayı tək oldu, ona görə sənə həmsöhbət düşmədi. Gələn həftə birinci növbə sənindir.",
  button_done: "Görüşdük",
  button_leave: "Coffee Roulette-dən çıx",
  button_join: "Qoşul",
  thread_name: "☕ Qəhvə · {week}",
  thread_hello: "{user1}, {user2}, bu həftə Coffee Roulette sizi görüşdürür!",
  starters_title: "Söhbətə başlamaq üçün 3 sual",
  thread_body:
    "{questions}\n\nBirincidən başlayın, hər suala ikiniz də cavab verin. İstəmədiyiniz sualı ötürə bilərsiniz. Uyğun vaxtı elə burada razılaşdırın.\n\nGörüşəndən sonra hər ikiniz “Görüşdük” düyməsini basın: hər birinizə +{points} AzC, +{xp} XP verilir.",
  channel_body:
    "{questions}\n\nHər suala ikiniz də cavab verin, istəmədiyinizi ötürə bilərsiniz. Söhbəti burada və ya sizə rahat olan başqa yerdə apara bilərsiniz.\n\nGörüşəndən sonra hər ikiniz “Görüşdük” düyməsini basın: hər birinizə +{points} AzC, +{xp} XP verilir.",
  not_member_title: "Belə bir cütün yoxdur",
  not_member_body:
    "Görüşü yalnız cütün iki üzvü təsdiqləyə bilər. Üzvlərdən biri öz məlumatlarını silibsə, cüt də silinir.",
  expired_title: "Vaxt keçib",
  expired_body:
    "Görüşü təsdiqləmək üçün cütlər elan olunandan sonra {days} gün vaxt var. Gələn dəfə görüşənədək!",
  waiting_title: "Qeyd olundu",
  waiting_body: "{user} təsdiqləyən kimi mükafatı ikiniz də alacaqsınız.",
  waiting_gone:
    "{user} serverdən çıxıb, ona görə görüşü təsdiqləyə bilmir. Mükafat yalnız ikiniz də təsdiqləyəndə verilir.",
  waiting_thread:
    "{user} görüşü təsdiqlədi. {partner}, görüşmüsünüzsə, sən də “Görüşdük” düyməsini bas.",
  complete_title: "Görüş təsdiqləndi",
  complete_body: "+{points} AzC, +{xp} XP",
  complete_thread:
    "☕ {user1} və {user2} görüşdü. Hər birinə +{points} AzC, +{xp} XP.",
  already_title: "Görüş artıq təsdiqlənib",
  already_body: "Mükafat hər ikinizin hesabına yazılıb.",
  left_title: "Coffee Roulette-dən çıxdın",
  left_body:
    "Daha cütlərə daxil edilməyəcəksən. Bu həftə cütün varsa, o qalır. Fikrini dəyişsən, aşağıdakı düymə ilə və ya `/preferences` ilə yenidən qoşula bilərsən.",
  joined_title: "Coffee Roulette-ə qoşuldun",
  joined_body:
    "Cütlər cümə günləri seçilir və kanalda elan olunur, cütü olmayanlar üçün şənbə saat 12:00-da bir də seçim olur. Həmin günə qədərki {days} gündə serverdə aktiv olmusansa, sənə də həmsöhbət seçilir. İştirakçı az olanda bəzi həftələr cüt alınmaya bilər.\n\nÇıxana qədər hər həftə iştirak edirsən. Çıxmaq üçün aşağıdakı düyməni bas və ya `/preferences` yaz.",
  off_title: "Coffee Roulette bağlıdır",
  off_body: "Bu serverdə hazırda cütlər seçilmir, ona görə qoşulmaq olmur.",
  untracked_title: "Hələ qoşula bilmirsən",
  untracked_body:
    "Fəaliyyətinin qeydini dayandırmısan, ona görə bot səni cütlərə daxil edə bilmir. Əvvəlcə `/mydata resume` yaz, sonra yenidən “Qoşul” düyməsini bas.",
  nudge_both:
    "{users}, hələ görüşməmisinizsə, 15 dəqiqəlik söhbət də kifayətdir. Bu həftə alınmasa, eybi yoxdur: təsdiq {date} tarixinədək açıqdır.",
  nudge_answer:
    "{users}, {partner} burada sənə yazıb. Hələ görüşməmisinizsə, sənə uyğun vaxtı yaz: 15 dəqiqəlik söhbət də kifayətdir. Bu həftə alınmasa, bunu da yazmaq olar. Təsdiq {date} tarixinədək açıqdır.",
  nudge_talked:
    "{users}, görüşəndən sonra ikiniz də “Görüşdük” düyməsini basın. Təsdiq {date} tarixinədək açıqdır.",
  nudge_one:
    "{users}, həmsöhbətin artıq görüşü təsdiqləyib. Görüşmüsünüzsə, sən də “Görüşdük” düyməsini bas. Təsdiq {date} tarixinədək açıqdır.",
};

const en: Record<keyof typeof az, string> = {
  announce_title: "☕ This week's coffee pairs",
  announce_body:
    "Each pair takes 15-20 minutes to get to know each other: by text, on a call or in person, whatever suits them.\n\nWant to take part too? Press “Join” and there is a second draw on Saturday at 12:00 for everyone without a partner.",
  late_title: "☕ More coffee pairs this week",
  late_body:
    "Take 15-20 minutes to get to know each other, whatever way suits you. The next pairs are drawn on Friday.",
  invite_title: "☕ Meet one member every Friday",
  invite_body:
    "Every Friday Coffee Roulette draws random pairs from those who joined. Each pair gets a private thread and 3 questions to start with. 15-20 minutes is enough: by text, on a call or in person.\n\nOnly people who joined are drawn. Pairs are announced in this channel, and you can leave at any time.",
  sitting_out:
    "{user}, we had an odd number of people this week, so you have no partner. If someone joins before 12:00 tomorrow, you may be paired with them. If not, you are first in line next week.",
  sitting_out_late:
    "{user}, we had an odd number of people this week, so you have no partner. You are first in line next week.",
  button_done: "We met",
  button_leave: "Leave Coffee Roulette",
  button_join: "Join",
  thread_name: "☕ Coffee · {week}",
  thread_hello:
    "{user1}, {user2}, Coffee Roulette brings you together this week!",
  starters_title: "3 questions to get you talking",
  thread_body:
    "{questions}\n\nStart with the first one, and both answer each question. Skip any you don't feel like answering. You can agree on a time right here.\n\nAfterwards you both press “We met”: each of you gets +{points} AzC, +{xp} XP.",
  channel_body:
    "{questions}\n\nBoth of you answer each question, and skip any you don't feel like answering. Talk here or anywhere else that suits you.\n\nAfterwards you both press “We met”: each of you gets +{points} AzC, +{xp} XP.",
  not_member_title: "You have no such pair",
  not_member_body:
    "Only the two members of a pair can confirm that they met. When one of them deletes their data, the pair is deleted too.",
  expired_title: "Too late to confirm",
  expired_body:
    "A meeting can be confirmed for {days} days after the pairs are announced. See you in the next round!",
  waiting_title: "Noted",
  waiting_body: "Once {user} confirms too, you will both get the reward.",
  waiting_gone:
    "{user} has left the server and cannot confirm. The reward is given only when you both do.",
  waiting_thread:
    "{user} confirmed that you met. {partner}, if you did, press “We met” too.",
  complete_title: "Meeting confirmed",
  complete_body: "+{points} AzC, +{xp} XP",
  complete_thread: "☕ {user1} and {user2} met. +{points} AzC, +{xp} XP each.",
  already_title: "Meeting already confirmed",
  already_body: "You have both received the reward.",
  left_title: "You left Coffee Roulette",
  left_body:
    "You will not be in any more pairs. If you have a partner this week, that pair stays. If you change your mind, join again with the button below or with `/preferences`.",
  joined_title: "You joined Coffee Roulette",
  joined_body:
    "Pairs are drawn on Fridays and announced in the channel, with a second draw on Saturday at 12:00 for those without a partner. If you were active in the server in the {days} days before, you get a partner. While few people take part, some weeks may pass without a pair.\n\nYou take part every week until you leave. To leave, press the button below or use `/preferences`.",
  off_title: "Coffee Roulette is off",
  off_body: "No pairs are drawn in this server right now, so you can't join.",
  untracked_title: "You can't join yet",
  untracked_body:
    "You turned activity recording off, so the bot cannot include you in the pairs. Use `/mydata resume` first, then press “Join” again.",
  nudge_both:
    "{users}, if you have not met yet, a 15-minute chat is plenty. If this week does not work out, that is fine: you can confirm until {date}.",
  nudge_answer:
    "{users}, {partner} has written to you here. If you have not met yet, say when it suits you: a 15-minute chat is plenty. If this week does not work out, that is fine to say too. You can confirm until {date}.",
  nudge_talked:
    "{users}, once you have met, both of you press “We met”. You can confirm until {date}.",
  nudge_one:
    "{users}, your partner confirmed that you met. If you did, press “We met” too. You can confirm until {date}.",
};

export const tCoffee = createTranslator({ az, en });

/**
 * Conversation starters from light to personal. Each pair gets one from every
 * level: opening up gradually and in turns brings strangers closer than small
 * talk does.
 */
export const ICEBREAKERS: Record<Lang, readonly (readonly string[])[]> = {
  az: [
    [
      "Bu həftə səni nə güldürdü?",
      "Çay, yoxsa qəhvə? Günün ilk fincanını necə içirsən?",
      "Son vaxtlar bəyəndiyin film, kitab, oyun və ya mahnı hansıdır?",
      "İş masanda onsuz keçinə bilmədiyin əşya hansıdır?",
      "Telefonunda ən çox açdığın tətbiq hansıdır və niyə?",
      "Bir günlüyə istənilən şəhərə gedə bilsəydin, haranı seçərdin?",
      "Boş şənbə günün necə keçir?",
      "Bu sahəyə gəlməsəydin, nə ilə məşğul olardın?",
      "Ən çox tövsiyə etdiyin restoran və ya kafe hansıdır?",
    ],
    [
      "Bu sahəyə necə gəldin? Hər şey nədən başladı?",
      "Hazırda nə üzərində işləyirsən və ən maraqlı tərəfi nədir?",
      "Son vaxtlar öyrəndiyin hansı şey fikrini dəyişdi?",
      "Sənə verilən ən faydalı məsləhət nə olub?",
      "Vaxtın və pulun bol olsaydı, hansı layihəni qurardın?",
      "İşində səni ən çox nə yorur, nə həvəsləndirir?",
      "Bir bacarığı bir gecədə öyrənə bilsəydin, hansını seçərdin?",
      "Yaxşı komanda yoldaşı səncə necə olmalıdır?",
      "Bu il hansı qərarından razısan?",
    ],
    [
      "İndi “yaxşı ki, olub” dediyin bir uğursuzluğun varmı?",
      "Çətin vaxtında kimin dəstəyi sənə çox kömək edib?",
      "Hansı işdə özünə inanmaq sənə çətin gəlir?",
      "Beş il sonra gününün necə keçməsini istərdin?",
      "İnsanlar səninlə bağlı ən çox nəyi səhv başa düşür?",
      "Hansı təcrübə səni gözlədiyindən çox dəyişib?",
      "Hazırda hansı sualın cavabını axtarırsan?",
      "Fəxr etdiyin, amma haqqında nadir hallarda danışdığın nədir?",
      "Hazırda sənə nə kömək edərdi?",
    ],
  ],
  en: [
    [
      "What made you laugh this week?",
      "Tea or coffee? How do you take the first cup of the day?",
      "Which film, book, game or song did you enjoy recently?",
      "What is the one thing on your desk you could not do without?",
      "Which app do you open most, and why?",
      "If you could spend one day in any city, where would you go?",
      "What does a free Saturday look like for you?",
      "If you had never gone into tech, what would you be doing?",
      "Which café or restaurant do you recommend most often?",
    ],
    [
      "How did you get into this field? What started it?",
      "What are you working on now, and what is the most interesting part?",
      "What did you learn recently that changed your mind?",
      "What is the most useful advice you ever got?",
      "If you had plenty of time and money, which project would you build?",
      "What drains you most at work, and what gives you energy?",
      "If you could learn one skill overnight, which would it be?",
      "What makes someone a good teammate, in your view?",
      "Which decision from this year are you happy with?",
    ],
    [
      "Is there a failure you are now glad happened?",
      "Whose support helped you a lot in a difficult time?",
      "Where do you find it hard to believe in yourself?",
      "What would you like an ordinary day to look like in five years?",
      "What do people most often get wrong about you?",
      "Which experience changed you more than you expected?",
      "Which question are you looking for an answer to at the moment?",
      "What are you proud of but rarely talk about?",
      "What is one thing that would help you right now?",
    ],
  ],
};
