import { createTranslator } from "./translate.js";
import type { Lang } from "./translate.js";

const az = {
  announce_title: "☕ Bu həftənin qəhvə cütləri",
  announce_body:
    "Həmsöhbətinlə 15-20 dəqiqə vaxt ayırıb tanış ol: yazışma, səsli söhbət və ya canlı görüş, hansı rahatdırsa.\n\nGörüşəndən sonra hər ikiniz “Görüşdük” düyməsini basın: hər birinizə +{points} AzC, +{xp} XP verilir.",
  sitting_out:
    "{user}, bu həftə iştirakçıların sayı tək oldu, ona görə sənə həmsöhbət düşmədi. Gələn dəfə birinci növbə sənindir.",
  button_done: "Görüşdük",
  button_leave: "Coffee Roulette-dən çıx",
  button_join: "Yenidən qoşul",
  thread_name: "☕ Qəhvə · {week}",
  thread_hello: "{user1}, {user2}, bu həftə Coffee Roulette sizi görüşdürür!",
  starters_title: "Söhbətə başlamaq üçün 3 sual",
  thread_body:
    "{questions}\n\nBirincidən başlayın, hər suala ikiniz də cavab verin. İstəmədiyiniz sualı ötürə bilərsiniz. Uyğun vaxtı elə burada razılaşdırın.\n\nGörüşəndən sonra hər ikiniz “Görüşdük” düyməsini basın: hər birinizə +{points} AzC, +{xp} XP verilir.",
  channel_body:
    "{questions}\n\nHər suala ikiniz də cavab verin, istəmədiyinizi ötürə bilərsiniz. Söhbəti burada və ya sizə rahat olan başqa yerdə apara bilərsiniz.",
  not_member_title: "Bu cütlərin arasında deyilsən",
  not_member_body: "Görüşü yalnız cütün iki üzvü təsdiqləyə bilər.",
  expired_title: "Vaxt keçib",
  expired_body:
    "Görüşü təsdiqləmək üçün cütlər elan olunandan sonra {days} gün vaxt var. Gələn dəfə görüşənədək!",
  waiting_title: "Qeyd olundu",
  waiting_body: "İndi {user} də təsdiqləsə, mükafatı ikiniz də alacaqsınız.",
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
    "Növbəti cütlərə daxil edilməyəcəksən, bu həftəki cütün isə qalır. Aşağıdakı düymə ilə və ya sonra `/preferences` ilə qayıda bilərsən.",
  joined_title: "Yenidən siyahıdasan",
  joined_body:
    "Cütlər cümə günləri seçilir. Həmin günə qədərki {days} gündə aktiv olmusansa, sən də daxil edilirsən.",
  joined_untracked:
    "Amma fəaliyyətinin qeydini dayandırmısan, ona görə bot səni cütlərə daxil edə bilmir. Qeydi `/mydata resume` ilə aça bilərsən.",
  nudge_both:
    "{users}, hələ görüşməmisinizsə, 15 dəqiqəlik söhbət də kifayətdir. Bu həftə alınmasa, eybi yoxdur: təsdiq {date} tarixinədək açıqdır.",
  nudge_one:
    "{users}, həmsöhbətin görüşü təsdiqləyib. Görüşmüsünüzsə, sən də “Görüşdük” düyməsini bas. Təsdiq {date} tarixinədək açıqdır.",
};

const en: Record<keyof typeof az, string> = {
  announce_title: "☕ This week's coffee pairs",
  announce_body:
    "Take 15-20 minutes to get to know your partner: by text, on a call or in person, whatever suits you both.\n\nAfterwards you both press “We met”: each of you gets +{points} AzC, +{xp} XP.",
  sitting_out:
    "{user}, we had an odd number of people this week, so you have no partner. You are first in line next time.",
  button_done: "We met",
  button_leave: "Leave Coffee Roulette",
  button_join: "Join again",
  thread_name: "☕ Coffee · {week}",
  thread_hello:
    "{user1}, {user2}, Coffee Roulette brings you together this week!",
  starters_title: "3 questions to get you talking",
  thread_body:
    "{questions}\n\nStart with the first one, and both answer each question. Skip any you don't feel like answering. You can agree on a time right here.\n\nAfterwards you both press “We met”: each of you gets +{points} AzC, +{xp} XP.",
  channel_body:
    "{questions}\n\nBoth of you answer each question, and skip any you don't feel like answering. Talk here or anywhere else that suits you.",
  not_member_title: "You are not in these pairs",
  not_member_body: "Only the two members of a pair can confirm that they met.",
  expired_title: "Too late to confirm",
  expired_body:
    "A meeting can be confirmed for {days} days after the pairs are announced. See you in the next round!",
  waiting_title: "Noted",
  waiting_body: "Once {user} confirms too, you will both get the reward.",
  waiting_thread:
    "{user} confirmed that you met. {partner}, if you did, press “We met” too.",
  complete_title: "Meeting confirmed",
  complete_body: "+{points} AzC, +{xp} XP",
  complete_thread: "☕ {user1} and {user2} met. +{points} AzC, +{xp} XP each.",
  already_title: "Meeting already confirmed",
  already_body: "You have both received the reward.",
  left_title: "You left Coffee Roulette",
  left_body:
    "You will not be in the next pairs, but your pair this week stays. Come back with the button below, or later with `/preferences`.",
  joined_title: "You are back in",
  joined_body:
    "Pairs are drawn on Fridays. If you were active in the {days} days before, you are included.",
  joined_untracked:
    "But you turned activity recording off, so the bot cannot include you in the pairs. `/mydata resume` turns it on again.",
  nudge_both:
    "{users}, if you have not met yet, a 15-minute chat is plenty. If this week does not work out, that is fine: you can confirm until {date}.",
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
