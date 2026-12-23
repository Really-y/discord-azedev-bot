import { createTranslator } from "./translate.js";

const az = {
  denied_title: "İcazə yoxdur",
  denied_body: "Bu əmr adminlər üçündür.",
  denied_admins:
    "Admin siyahısını yalnız serverdə Administrator icazəsi olanlar və ya `.env` faylında göstərilən adminlər dəyişə bilər.",

  channel_daily: "📅 Günün sualı",
  channel_coffee: "☕ Coffee Roulette",
  channel_leaderboard: "🏆 Liderlər və həftənin yekunu",
  channel_welcome: "👋 Yeni üzvlər",
  channel_community: "🎯 İcma (birgə hədəf, anonim sorğu)",
  channel_admin_report: "🛠️ Admin hesabatı",
  role_activ: "🟢 Active Member (5-ci səviyyə)",
  role_veteran: "🔵 Veteran (10-cu səviyyə)",
  role_elit: "🟣 Elite (20-ci səviyyə)",
  role_ping_role: "🔔 Günün sualı bildirişi",
  role_greeter: "👋 Qarşılayanlar",

  topic_daily: "Hər gün yeni sual: fikrini yaz, başqalarına cavab ver",
  topic_coffee: "Hər həftə təsadüfi cütlər: qısa söhbət, yeni tanışlıq",
  topic_leaderboard: "Həftənin yekunu və liderlər",
  topic_welcome: "Yeni üzvləri burada salamlayırıq",
  topic_community: "Həftənin birgə hədəfi və qısa anonim sorğu",
  topic_admin_report:
    "İcmanın ümumi vəziyyəti haqqında hesabatlar (yalnız adminlər)",

  view_title: "Bot tənzimləmələri",
  view_channels: "Kanallar",
  view_roles: "Rollar",
  view_daily_hour: "Günün sualının vaxtı",
  view_language: "Dil",
  not_set: "təyin olunmayıb",
  turned_off: "söndürülüb",
  language_name: "Azərbaycan dili",
  view_hint:
    "Dəyişmək üçün: `/ayar channel`, `/ayar role`, `/ayar daily-hour`, `/ayar language`. Kanalı söndürmək üçün: `/ayar off`. `/ayar setup` çatışmayan kanal və rolları yaradır, “Günün sualı bildirişi” rolunu isə özün seçirsən.",

  channel_set_title: "Kanal təyin olundu",
  channel_set: "{label}: {channel}",
  channel_off_title: "Kanal söndürüldü",
  channel_off:
    "{label}: söndürüldü. Kanalın özü silinmədi. Yenidən açmaq üçün `/ayar channel`.",
  channel_public_warning:
    "⚠️ Bu kanalı bütün üzvlər görür. Hesabatlar üçün gizli kanal seçmək daha yaxşıdır.",
  channel_send_warning:
    "⚠️ Botun bu kanalda mesaj yazmaq və ya embed göndərmək icazəsi yoxdur.",
  role_set_title: "Rol təyin olundu",
  role_set: "{label}: {role}",
  role_refused_title: "Bu rol uyğun deyil",
  role_problem_no_permission: "Botun **Manage Roles** icazəsi yoxdur.",
  role_problem_managed:
    "Bu rolu Discord və ya bir inteqrasiya idarə edir, onu üzvlərə vermək olmur.",
  role_problem_too_high:
    "Bu rol botun rolundan yuxarıdadır. Server tənzimləmələrində botun rolunu ondan yuxarı qaldır.",
  role_problem_dangerous:
    "Bu rolun idarəetmə icazələri var. Bot belə rolları avtomatik paylamır.",
  role_problem_private:
    "Bu rol bəzi kanal və ya icazələri dəyişir. Onu yalnız serverdə **Manage Roles** icazəsi olan admin seçə bilər.",

  daily_hour_title: "Vaxt dəyişdi",
  daily_hour_set:
    "Günün sualının yeni vaxtı: **{time}**. Bugünkü sual artıq paylaşılıbsa, dəyişiklik sabahdan görünəcək. Üzvlərin ən aktiv olduğu saatları `/health` göstərir.",

  language_set_title: "Dil dəyişdi",
  language_set: "Bot bundan sonra Azərbaycan dilində yazacaq.",

  setup_title: "Quraşdırma nəticəsi",
  setup_kept: "✅ {label}: {target} (artıq hazırdır)",
  setup_linked: "🔗 {label}: mövcud {target} istifadə olunur",
  setup_created: "🆕 {label}: {target} yaradıldı",
  setup_off: "⏸️ {label}: söndürülüb, açmaq üçün `/ayar channel`",
  setup_no_channels: "❌ {label}: botun **Manage Channels** icazəsi yoxdur",
  setup_no_roles: "❌ {label}: botun **Manage Roles** icazəsi yoxdur",
  setup_failed:
    "❌ {label}: alınmadı. Botun icazələrini yoxla və yenidən cəhd et",
  setup_private_note:
    "Admin hesabatı kanalını yalnız administratorlar və bot görür. Başqalarına girişi kanalın öz tənzimləmələrindən verə bilərsən.",

  admins_title: "Bot adminləri",
  admins_none:
    "Əlavə admin yoxdur. Administrator icazəsi olanlar botu onsuz da idarə edə bilir.",
  admins_user_missing: "`user` sahəsində üzvü seç.",
  admins_bot: "Botu admin etmək olmaz.",
  admins_added: "{user} artıq bot adminidir.",
  admins_removed: "{user} artıq bot admini deyil.",
  admins_not_listed: "{user} admin siyahısında deyil.",
  admins_env:
    "{user} `.env` faylında göstərilib və yalnız oradan silinə bilər.",
  admins_failed_title: "Dəyişiklik edilmədi",

  notify_too_long_title: "Mətn çox uzundur",
  notify_too_long:
    "Mətn {length} simvoldur, ən çoxu {max} ola bilər. Qısalt və yenidən göndər.",
  notify_channel_title: "Kanal uyğun deyil",
  notify_channel:
    "Bu kanala mesaj göndərmək mümkün deyil. Başqa mətn kanalı seç.",
  notify_preview_title: "Ön baxış",
  notify_preview:
    "Yuxarıdakı mesaj {channel} kanalına göndəriləcək və **@everyone** ilə hamıya bildiriş gedəcək.\nTəsdiqləmək üçün 15 dəqiqən var.",
  notify_no_everyone:
    "⚠️ Botun bu kanalda **Mention Everyone** icazəsi yoxdur: mesaj göndərilər, amma bildiriş getməz.",
  notify_send: "Göndər",
  notify_cancel: "Ləğv et",
  notify_sent_title: "Elan göndərildi",
  notify_sent: "Elan {channel} kanalındadır.",
  notify_cancelled_title: "Elan ləğv olundu",
  notify_cancelled: "Heç nə göndərilmədi.",
  notify_expired_title: "Ön baxışın vaxtı bitib",
  notify_expired: "Heç nə göndərilmədi. `/notify` əmrini yenidən işə sal.",
  notify_failed_title: "Göndərmək alınmadı",
  notify_failed:
    "Botun {channel} kanalında yazmaq icazəsini yoxla, sonra yenidən **Göndər** düyməsini bas.",
  notify_author: "Göndərən",
  announcement: [
    "**Azedev botu yeniləndi. Nə dəyişdi?**",
    "",
    "🎯 **Tapşırıqlar:** hər gün 3 kiçik tapşırıq, birini dəyişmək olar. `/quests`",
    "🔥 **Seriya:** həftədə bir gün yazmaq bəsdir. Bir həftə buraxsan da, seriyan qalır.",
    "🙏 **Təşəkkür:** kömək edənin mesajına `!təşəkkür` ilə cavab ver və ya `/thanks` yaz.",
    "📅 **Günün sualı:** hər gün yeni mövzu, cavab yazana xal. `/daily view`",
    "☕ **Coffee Roulette:** hər həftə təsadüfi bir üzvlə qısa söhbət. Qoşulmaq üçün: `/preferences`",
    "🤝 **Birgə hədəf:** həftəlik hədəfə hamımız birlikdə çatırıq. `/goal`",
    "🏆 **Liderlər:** həftəlik siyahı hər bazar ertəsi sıfırlanır. `/leaderboard`",
    "🛍️ **Mağaza:** AzC xallarını rollara xərclə. `/shop view`",
    "",
    "🧭 **Özün haqqında**",
    "`/quiz` 6 qısa sualla sənə uyğun iştirak üsulunu tapır. `/insights` fəaliyyətinin icmalıdır: yalnız razılığınla hazırlanır və yalnız sən görürsən.",
    "",
    "🔒 **Məxfilik**",
    "Bot mesajların mətnini saxlamır. Xatırlatma, Coffee Roulette və təbrik seçimlərini `/preferences` ilə dəyişə, məlumatını `/mydata` ilə yükləyə və ya silə bilərsən.",
    "",
    "Haradan başlamalı? `/quests` yaz. Bütün əmrlər: `/help`",
  ].join("\n"),
};

const en: Record<keyof typeof az, string> = {
  denied_title: "No permission",
  denied_body: "This command is for admins.",
  denied_admins:
    "Only members with the Administrator permission, or admins listed in `.env`, can change the admin list.",

  channel_daily: "📅 Daily question",
  channel_coffee: "☕ Coffee Roulette",
  channel_leaderboard: "🏆 Leaderboard and weekly recap",
  channel_welcome: "👋 New members",
  channel_community: "🎯 Community (shared goal, anonymous poll)",
  channel_admin_report: "🛠️ Admin report",
  role_activ: "🟢 Active Member (level 5)",
  role_veteran: "🔵 Veteran (level 10)",
  role_elit: "🟣 Elite (level 20)",
  role_ping_role: "🔔 Daily question ping",
  role_greeter: "👋 Greeters",

  topic_daily: "A new question every day: share your view, reply to others",
  topic_coffee: "A random pair every week: a short chat, a new connection",
  topic_leaderboard: "Weekly recap and leaderboard",
  topic_welcome: "Where we say hello to new members",
  topic_community: "This week's shared goal and a short anonymous poll",
  topic_admin_report: "Reports on how the community is doing (admins only)",

  view_title: "Bot settings",
  view_channels: "Channels",
  view_roles: "Roles",
  view_daily_hour: "Daily question time",
  view_language: "Language",
  not_set: "not set",
  turned_off: "turned off",
  language_name: "English",
  view_hint:
    "To change them: `/ayar channel`, `/ayar role`, `/ayar daily-hour`, `/ayar language`. To turn a channel off: `/ayar off`. `/ayar setup` creates missing channels and roles; you choose the daily question ping role yourself.",

  channel_set_title: "Channel set",
  channel_set: "{label}: {channel}",
  channel_off_title: "Channel turned off",
  channel_off:
    "{label}: turned off. The channel itself was not deleted. Use `/ayar channel` to turn it back on.",
  channel_public_warning:
    "⚠️ Every member can see this channel. A private one is better for reports.",
  channel_send_warning:
    "⚠️ The bot isn't allowed to send messages or embeds in this channel.",
  role_set_title: "Role set",
  role_set: "{label}: {role}",
  role_refused_title: "This role doesn't fit",
  role_problem_no_permission: "The bot lacks the **Manage Roles** permission.",
  role_problem_managed:
    "Discord or an integration manages this role, so it can't be given to members.",
  role_problem_too_high:
    "This role is above the bot's role. Move the bot's role higher in the server settings.",
  role_problem_dangerous:
    "This role has moderation or management permissions. The bot doesn't hand those out automatically.",
  role_problem_private:
    "This role changes channels or permissions. Only an admin with the **Manage Roles** permission in this server can choose it.",

  daily_hour_title: "Time changed",
  daily_hour_set:
    "The daily question will be posted at **{time}** from now on. If today's is already out, the change shows tomorrow. `/health` shows when members are most active.",

  language_set_title: "Language changed",
  language_set: "The bot will write in English from now on.",

  setup_title: "Setup result",
  setup_kept: "✅ {label}: {target} (already in place)",
  setup_linked: "🔗 {label}: using the existing {target}",
  setup_created: "🆕 {label}: created {target}",
  setup_off: "⏸️ {label}: turned off, use `/ayar channel` to turn it on",
  setup_no_channels:
    "❌ {label}: the bot lacks the **Manage Channels** permission",
  setup_no_roles: "❌ {label}: the bot lacks the **Manage Roles** permission",
  setup_failed:
    "❌ {label}: didn't work. Check the bot's permissions and try again",
  setup_private_note:
    "Only administrators and the bot can see the admin report channel. Give others access in the channel's own settings.",

  admins_title: "Bot admins",
  admins_none:
    "No extra admins. Members with the Administrator permission can manage the bot anyway.",
  admins_user_missing: "Pick a member in the `user` option.",
  admins_bot: "A bot can't be an admin.",
  admins_added: "{user} is now a bot admin.",
  admins_removed: "{user} is no longer a bot admin.",
  admins_not_listed: "{user} isn't on the admin list.",
  admins_env: "{user} is listed in `.env` and can only be removed there.",
  admins_failed_title: "Nothing changed",

  notify_too_long_title: "The text is too long",
  notify_too_long:
    "The text has {length} characters; the limit is {max}. Shorten it and try again.",
  notify_channel_title: "This channel doesn't work",
  notify_channel:
    "Messages can't be sent to this channel. Pick another text channel.",
  notify_preview_title: "Preview",
  notify_preview:
    "The message above will be posted in {channel} and will notify everyone through **@everyone**.\nYou have 15 minutes to confirm.",
  notify_no_everyone:
    "⚠️ The bot lacks the **Mention Everyone** permission in this channel: the message will be posted, but nobody will be notified.",
  notify_send: "Send",
  notify_cancel: "Cancel",
  notify_sent_title: "Announcement sent",
  notify_sent: "The announcement is in {channel}.",
  notify_cancelled_title: "Announcement cancelled",
  notify_cancelled: "Nothing was sent.",
  notify_expired_title: "This preview has expired",
  notify_expired: "Nothing was sent. Run `/notify` again.",
  notify_failed_title: "Could not send it",
  notify_failed:
    "Check that the bot may write in {channel}, then press **Send** again.",
  notify_author: "Sent by",
  announcement: [
    "**The Azedev bot has been updated. What's new?**",
    "",
    "🎯 **Quests:** three small ones every day, and you can swap one. `/quests`",
    "🔥 **Streaks:** one active day a week is enough, and missing one week does not end it.",
    "🙏 **Thanks:** reply `!thanks` to someone who helped you, or use `/thanks`.",
    "📅 **Daily question:** a new topic every day, points for every answer. `/daily view`",
    "☕ **Coffee Roulette:** a short chat with a random member every week. Join with `/preferences`",
    "🤝 **Shared goal:** a weekly goal we reach together. `/goal`",
    "🏆 **Leaderboard:** the weekly board restarts every Monday. `/leaderboard`",
    "🛍️ **Shop:** spend AzC points on roles. `/shop view`",
    "",
    "🧭 **About you**",
    "`/quiz` finds the way of taking part that suits you in 6 short questions. `/insights` is a look at your own activity: made only with your consent, seen only by you.",
    "",
    "🔒 **Privacy**",
    "The bot doesn't store the text of messages. Choose reminders, Coffee Roulette and celebrations with `/preferences`; download or delete your data with `/mydata`.",
    "",
    "Where to start? Try `/quests`. All commands: `/help`",
  ].join("\n"),
};

export const tAdmin = createTranslator({ az, en });
