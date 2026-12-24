import { createTranslator } from "./translate.js";

const az = {
  topic_frontend: "Frontend",
  topic_backend: "Backend",
  topic_mobile: "Mobil",
  topic_data: "Verilənlər bazası",
  topic_devops: "DevOps",
  topic_ai: "Süni intellekt",
  topic_design: "Dizayn",
  topic_startup: "Startap və biznes",
  topic_marketing: "Marketinq",
  topic_career: "Karyera",
  ask: "🙋 {helpers}, bu sual hələ açıq görünür. Mövzu: **{topics}**. Bir cümləlik istiqamət də kömək edər.\n-# Yalnız bu mövzuda köməyə razı olanlara yazılır.",
  ask_unsure:
    "🙋 {helpers}, bu suala hələ cavab yazmamısansa, kömək edə bilərsən? Mövzu: **{topics}**. Bir cümləlik istiqamət də kömək edər.\n-# Yalnız bu mövzuda köməyə razı olanlara yazılır.",
  ask_intro:
    "👋 {helpers}, {user} özünü təqdim edib və ortaq mövzunuz var: **{topics}**. Salam və bir sual kifayətdir.\n-# Yalnız bu mövzuda köməyə razı olanlara yazılır.",
  answered: "-# ✅ Cavab yazılıb.",
  join: "Mən də kömək edərəm",
};

const en: Record<keyof typeof az, string> = {
  topic_frontend: "Frontend",
  topic_backend: "Backend",
  topic_mobile: "Mobile",
  topic_data: "Databases",
  topic_devops: "DevOps",
  topic_ai: "AI",
  topic_design: "Design",
  topic_startup: "Startups and business",
  topic_marketing: "Marketing",
  topic_career: "Career",
  ask: "🙋 {helpers}, this question still looks open. Topic: **{topics}**. Even a one-line pointer helps.\n-# Only members who offered to help with this topic are asked.",
  ask_unsure:
    "🙋 {helpers}, if you have not answered this yet, can you help? Topic: **{topics}**. Even a one-line pointer helps.\n-# Only members who offered to help with this topic are asked.",
  ask_intro:
    "👋 {helpers}, {user} introduced themselves and you share a topic: **{topics}**. A hello and one question is enough.\n-# Only members who offered to help with this topic are asked.",
  answered: "-# ✅ Answered.",
  join: "I can help too",
};

export const tHelpers = createTranslator({ az, en });
