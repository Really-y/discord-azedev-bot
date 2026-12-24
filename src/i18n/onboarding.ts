import { createTranslator } from "./translate.js";

const az = {
  welcome:
    "👋 {user}, xoş gəldin! Başlamaq üçün bir cümlə bəsdir: hazırda nə üzərində işləyirsən və ya nə öyrənirsən?",
  intro_button: "Özünü təqdim et",
  about_button: "Burada nə var?",
  modal_title: "Özünü təqdim et",
  doing_label: "Nə ilə məşğulsan?",
  doing_placeholder: "Məsələn: frontend yazıram, bir startapda işləyirəm",
  learning_label: "Nə öyrənmək istəyirsən? (məcburi deyil)",
  learning_placeholder: "Məsələn: sistem dizaynı, ilk müştərini necə tapmaq",
  fun_label: "Özün haqqında maraqlı fakt (məcburi deyil)",
  fun_placeholder: "Məsələn: həftəsonları dağa çıxıram",
  intro_title: "👋 {name} ilə tanış olun",
  intro_doing: "Nə ilə məşğuldur",
  intro_learning: "Nə öyrənmək istəyir",
  intro_fun: "Maraqlı fakt",
  intro_nudge: "Ortaq bir cəhət gördün? Bu mesaja cavab yaz.",
  intro_done_title: "Təqdimatın paylaşıldı",
  intro_done_body:
    "Təqdimatın kanaldadır. Kimsə cavab yazanda sənə bildiriş gələcək.",
  meanwhile_waiting:
    "Bu arada mövzuna yaxın bir mesaj cavab gözləyir: <#{channel}> · [bax]({url}). Bir cümlə də bəs edir.",
  meanwhile_question: "Bu arada günün sualına bax: **{question}**",
  intro_already_posted:
    "Bu forma yalnız bir dəfə doldurulur. Özün haqqında nəsə əlavə etmək istəsən, birbaşa kanalda yaz.",
  intro_opted_out:
    "Bot sənin haqqında qeyd aparmır, ona görə təqdimatı onun vasitəsilə paylaşmaq olmur. Özün haqqında birbaşa kanalda yaza bilərsən.",
  intro_empty:
    "Birinci sual boş qalıb. Nə ilə məşğul olduğunu bir neçə sözlə yaz.",
  intro_your_text: "Yazdıqların:",
  intro_timed_out:
    "Hazırda serverdə yazmağın müvəqqəti dayandırılıb. Müddət bitəndən sonra yenidən cəhd et.",
  intro_failed:
    "Bot bu kanala yaza bilmədi. Bir az sonra yenidən cəhd et və ya birbaşa kanalda yaz.",
  about_title: "Rahat başlanğıc",
  about_daily_name: "💬 Günün sualı",
  about_daily:
    "Demək olar ki, hər gün bir sual. Bir cümləlik cavab da kifayətdir. Kanal: <#{channel}>.",
  about_quests_name: "🎯 Gündəlik tapşırıqlar",
  about_quests:
    "Hər gün üç kiçik tapşırıq, məsələn, kiməsə cavab yazmaq. Baxmaq üçün: `/quests`",
  about_coffee_name: "☕ Coffee Roulette",
  about_coffee:
    "Cümə günləri təsadüfi seçilmiş bir üzvlə 15-20 dəqiqəlik söhbət. Yalnız istəyənlər üçündür: aşağıdakı “Qoşul” düyməsini bas. Cütlər <#{channel}> kanalında elan olunur.",
  about_dm_name: "✉️ Xatırlatma istəyirsən?",
  about_dm:
    "Sən açmasan, bot sənə şəxsi mesaj yazmır. Xatırlatmanı `/preferences` ilə aça bilərsən.",
  alert:
    "<@&{role}>, yeni üzvümüz ilk mesajını yazıb. Kim salam verib söhbəti davam etdirmək istəyir?",
  alert_question:
    "<@&{role}>, yeni üzvümüz ilk mesajında sual verib. Kim salam verib cavab yaza bilər? Cavabı bilmirsənsə, bilən birini çağır.",
  alert_again:
    "<@&{role}>, yeni üzvümüzə salam deməyə vaxtı olan var? Bir cümlə kifayətdir.",
};

const en: Record<keyof typeof az, string> = {
  welcome:
    "👋 Welcome, {user}! One sentence is enough to start: what are you working on or learning right now?",
  intro_button: "Introduce yourself",
  about_button: "What's here?",
  modal_title: "Introduce yourself",
  doing_label: "What do you do?",
  doing_placeholder: "For example: I write frontend, I work at a startup",
  learning_label: "What do you want to learn? (optional)",
  learning_placeholder: "For example: system design, finding a first customer",
  fun_label: "A fun fact (optional)",
  fun_placeholder: "For example: I go hiking on weekends",
  intro_title: "👋 Meet {name}",
  intro_doing: "What they do",
  intro_learning: "What they want to learn",
  intro_fun: "Fun fact",
  intro_nudge: "Something in common? Reply to this message.",
  intro_done_title: "Your introduction is posted",
  intro_done_body:
    "It is in the channel now. You will be notified when someone replies.",
  meanwhile_waiting:
    "Meanwhile, a message close to your topic is waiting for an answer: <#{channel}> · [look]({url}). One sentence is enough.",
  meanwhile_question: "Meanwhile, here is today's question: **{question}**",
  intro_already_posted:
    "This form can be used only once. To add something about yourself, just write in the channel.",
  intro_opted_out:
    "The bot records nothing about you, so it can't post an introduction for you. You can write about yourself in the channel directly.",
  intro_empty: "The first question is empty. Say in a few words what you do.",
  intro_your_text: "What you wrote:",
  intro_timed_out:
    "You are timed out in this server. Try again once that is over.",
  intro_failed:
    "The bot couldn't write in this channel. Try again in a moment, or write in the channel directly.",
  about_title: "Easy ways to start",
  about_daily_name: "💬 Daily question",
  about_daily:
    "A question almost every day. A one-sentence answer is plenty. Find it in <#{channel}>.",
  about_quests_name: "🎯 Daily quests",
  about_quests:
    "Three small quests a day, such as replying to someone. See yours: `/quests`",
  about_coffee_name: "☕ Coffee Roulette",
  about_coffee:
    "On Fridays, a 15-20 minute chat with a randomly chosen member. Only for those who want it: press “Join” below. Pairs are announced in <#{channel}>.",
  about_dm_name: "✉️ Want reminders?",
  about_dm:
    "The bot never messages you privately unless you turn it on. You can turn reminders on with `/preferences`.",
  alert:
    "<@&{role}>, a new member has posted their first message. Who'd like to say hi and keep the conversation going?",
  alert_question:
    "<@&{role}>, a new member's first message is a question. Who can say hi and answer it? If you don't know, call someone who does.",
  alert_again:
    "<@&{role}>, does anyone have a moment to say hello to our new member? One sentence is enough.",
};

export const tOnboarding = createTranslator({ az, en });
