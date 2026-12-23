import { createTranslator } from "./translate.js";

const az = {
  question_title: "💬 Azedev-də bu günün sualı",
  question_body: "{question}\n\nBir cümləlik cavab da kifayətdir.",
  question_button: "Sualı aç",
  goal_title: "🎯 Azedev-də bu həftənin birgə hədəfi",
  goal_body:
    "Bu həftə serverdə hamının birlikdə çatmağa çalışdığı bir hədəf var. Nə qədər qaldığına buradan baxa bilərsən.",
  goal_button: "Hədəfə bax",
  why: "Bu xatırlatmanı /preferences ilə özün açmısan.",
  stop_button: "Xatırlatma göndərmə",
};

const en: Record<keyof typeof az, string> = {
  question_title: "💬 Today's question at Azedev",
  question_body: "{question}\n\nA one-sentence answer is plenty.",
  question_button: "Open the question",
  goal_title: "🎯 This week's shared goal at Azedev",
  goal_body:
    "Everyone in the server is working towards one goal this week. You can see how much is left here.",
  goal_button: "See the goal",
  why: "You turned this reminder on with /preferences.",
  stop_button: "Stop reminders",
};

export const tReengagement = createTranslator({ az, en });
