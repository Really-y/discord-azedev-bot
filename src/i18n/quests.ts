import type { QuestKey } from "../domain/quests.js";
import { createTranslator } from "./translate.js";

const az: Record<QuestKey, string> = {
  say_hi: "3 mesaj yaz",
  react_3: "3 mesaja reaksiya ver",
  chat_8: "8 mesaj yaz",
  two_channels: "2 fərqli kanalda yaz",
  reply_2: "2 mesaja cavab ver (reply)",
  reach_3: "3 fərqli üzvə cavab ver (reply)",
  thank_1: "Sənə kömək edən birinə təşəkkür et",
  reply_5: "5 mesaja cavab ver (reply)",
  answer_daily: "Günün sualına cavab ver",
  voice_15: "Səsli kanalda 15 dəqiqə söhbət et",
  welcome_1: "Yeni üzvə cavab yaz",
  three_channels: "3 fərqli kanalda yaz",
};

const en: Record<QuestKey, string> = {
  say_hi: "Send 3 messages",
  react_3: "React to 3 messages",
  chat_8: "Send 8 messages",
  two_channels: "Write in 2 different channels",
  reply_2: "Reply to 2 messages",
  reach_3: "Reply to 3 different members",
  thank_1: "Thank someone who helped you",
  reply_5: "Reply to 5 messages",
  answer_daily: "Answer the daily question",
  voice_15: "Talk in a voice channel for 15 minutes",
  welcome_1: "Reply to a new member",
  three_channels: "Write in 3 different channels",
};

export const tQuest = createTranslator({ az, en });
