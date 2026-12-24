import { createTranslator } from "./translate.js";

const az = {
  intro: "{user}, {replier} sənin təqdimatına cavab yazdı.",
  answer: "{user}, {replier} günün sualına yazdığın fikrə cavab verdi.",
  question:
    "{user}, {replier} sənin sualına cavab yazdı. İşinə yarasa, `/thanks` ilə bildir.",
  alert: "{user}, {replier} sənə yazdı.",
  message: "{user}, {replier} sənə yazdı.",
  welcome: "{user}, {replier} sənə yazdı.",
};

const en: Record<keyof typeof az, string> = {
  intro: "{user}, {replier} replied to your introduction.",
  answer: "{user}, {replier} replied to your answer to the daily question.",
  question:
    "{user}, {replier} replied to your question. If it helped, say so with `/thanks`.",
  alert: "{user}, {replier} wrote to you.",
  message: "{user}, {replier} wrote to you.",
  welcome: "{user}, {replier} wrote to you.",
};

export const tReplies = createTranslator({ az, en });
