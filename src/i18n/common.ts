import { createTranslator } from "./translate.js";

const az = {
  error_title: "Xəta",
  error_generic: "Nəsə alınmadı. Bir az sonra yenidən cəhd et.",
  stale_title: "Köhnə düymə",
  stale_body: "Bu düymə artıq işləmir. Əmri yenidən işə sal.",
  share_not_allowed:
    "Bu kanalda yazmaq icazən yoxdur, ona görə burada paylaşa bilmirəm.",
  server_only_title: "Yalnız serverdə",
  server_only_body: "Bu əmr yalnız serverdə işləyir.",
};

const en: Record<keyof typeof az, string> = {
  error_title: "Error",
  error_generic: "Something went wrong. Please try again in a moment.",
  stale_title: "Outdated button",
  stale_body: "This button no longer works. Run the command again.",
  share_not_allowed:
    "You aren't allowed to write in this channel, so I can't share it here.",
  server_only_title: "Server only",
  server_only_body: "This command only works in a server.",
};

export const tCommon = createTranslator({ az, en });
