import { createTranslator } from "./translate.js";

const az = {
  question_title: "💬 Azedev-də günün sualı",
  question_body: "{question}\n\nBir cümləlik cavab da kifayətdir.",
  question_button: "Sualı aç",
  read_title: "💬 Keçən həftə Azedev-də ən çox cavab alan sual",
  read_body:
    "{question}\n\nCavab sayı: {answers}. Yazmaq istəmirsənsə, oxumaq da olar.",
  read_button: "Cavabları oxu",
  goal_title: "🎯 Azedev-də bu həftənin birgə hədəfi",
  goal_body:
    "Bu həftə serverdə hamının birlikdə çatmağa çalışdığı bir hədəf var. Nə qədər qaldığına buradan baxa bilərsən.",
  goal_button: "Hədəfə bax",
  why: "Bu xatırlatmanı /preferences ilə özün açmısan.",
  stop_button: "Xatırlatmanı bağla",
};

const en: Record<keyof typeof az, string> = {
  question_title: "💬 Today's question at Azedev",
  question_body: "{question}\n\nA one-sentence answer is plenty.",
  question_button: "Open the question",
  read_title: "💬 Last week's most answered question at Azedev",
  read_body:
    "{question}\n\nAnswers: {answers}. If you don't feel like writing, reading is fine too.",
  read_button: "Read the answers",
  goal_title: "🎯 This week's shared goal at Azedev",
  goal_body:
    "Everyone in the server is working towards one goal this week. You can see how much is left here.",
  goal_button: "See the goal",
  why: "You turned this reminder on with /preferences.",
  stop_button: "Turn reminders off",
};

export const tReengagement = createTranslator({ az, en });
