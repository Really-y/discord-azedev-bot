import { createTranslator } from "./translate.js";

const az = {
  intro: "{user}, {replier} təqdimatına cavab yazdı.",
  answer: "{user}, {replier} günün sualına yazdığın fikrə cavab verdi.",
  welcome: "{user}, {replier} sənə yazdı.",
};

const en: Record<keyof typeof az, string> = {
  intro: "{user}, {replier} replied to your introduction.",
  answer: "{user}, {replier} replied to your answer to the daily question.",
  welcome: "{user}, {replier} wrote to you.",
};

export const tReplies = createTranslator({ az, en });
