import type { QuestKey } from "../domain/quests.js";
import { createTranslator } from "./translate.js";

const az: Record<QuestKey, string> = {
  say_hi: "3 mesaj yaz",
  react_3: "3 mesaja reaksiya ver",
  two_channels: "2 fərqli kanalda yaz",
  reply_2: "2 mesaja cavab ver (reply)",
  reach_2: "2 fərqli üzvə cavab ver (reply)",
  answer_daily: "Günün sualına cavab ver",
  voice_15: "Səsli kanalda 15 dəqiqə söhbət et",
  welcome_1: "Yeni üzvə cavab yaz",
  reach_3: "3 fərqli üzvə cavab ver (reply)",
};

const en: Record<QuestKey, string> = {
  say_hi: "Send 3 messages",
  react_3: "React to 3 messages",
  two_channels: "Write in 2 different channels",
  reply_2: "Reply to 2 messages",
  reach_2: "Reply to 2 different members",
  answer_daily: "Answer the daily question",
  voice_15: "Talk in a voice channel for 15 minutes",
  welcome_1: "Reply to a new member",
  reach_3: "Reply to 3 different members",
};

export const tQuest = createTranslator({ az, en });
