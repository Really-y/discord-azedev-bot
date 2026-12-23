import { createTranslator } from "./translate.js";

/** Permission and button names stay in English, as Discord shows them. */
const az = {
  denied: "Canlı görüşü yalnız bot adminləri yarada bilər.",
  button: "Canlı görüş yarat",

  modal_title: "Canlı görüş yarat",
  title_label: "Görüşün adı",
  title_default: "Nə üzərində işləyirəm",
  date_label: "Tarix (GG.AA.İİİİ)",
  time_label: "Başlama saatı (Bakı vaxtı)",
  time_hint: "Məsələn, 20:00. Görüş bir saatlıq yaradılır.",
  voice_label: "Səsli kanal",
  voice_hint: "Görüş başqa yerdədirsə, boş saxla.",
  place_label: "Başqa yer",
  place_hint: "Link və ya ünvan. Səsli kanal seçmisənsə, nəzərə alınmır.",

  problem_title: "Görüş yaradılmadı",
  problem_date:
    "Tarix oxunmadı. Belə yaz: gün.ay.il, məsələn, {date}. Təqvimdə olan gün olmalıdır.",
  problem_time:
    "Saat oxunmadı. Belə yaz: {time}. 00:00 ilə 23:59 arası olmalıdır.",
  problem_past: "Bu vaxt artıq keçib. Gələcək bir vaxt seç.",
  problem_far:
    "Bu tarix çox uzaqdır. Ən çoxu {max} gün sonraya görüş yaratmaq olur.",
  problem_place: "Görüşün yeri yoxdur. Səsli kanal seç və ya başqa yer yaz.",
  problem_failed: "Discord görüşü qəbul etmədi. Bir az sonra yenidən cəhd et.",
  missing_server:
    "Botun serverdə bu icazəsi çatmır: {permissions}. Server Settings → Roles bölməsində botun roluna ver, sonra yenidən cəhd et.",
  missing_channel:
    "Botun {channel} kanalında bu icazələri çatmır: {permissions}. Kanalın tənzimləmələrində botun roluna ver və ya başqa kanal seç.",
  entered:
    "**Yazdıqların**\nAd: {title}\nTarix: {date}\nSaat: {time}\nYer: {place}",

  created_title: "Görüş yaradıldı",
  exists_title: "Bu görüş artıq var",
  summary: "**{title}**\n{when}, {place}\n{url}",
  announce_offer:
    "İstəsən, bot {channel} kanalında qısa elan paylaşar. Heç kim qeyd olunmur (ping yoxdur).",
  announce_no_channel:
    "Elanı botun paylaşması üçün `/ayar channel` ilə icma kanalını təyin et.",
  announce_button: "Kanalda elan et",

  announcement:
    "📅 **{title}**\n{when}, {place}\nGəlmək istəyirsənsə, tədbirdə “Interested” düyməsini bas: başlayanda Discord xəbər verəcək.\n{url}",
  announced_title: "Elan paylaşıldı",
  announced: "Elan buradadır: {url}",
  announce_failed_title: "Elan paylaşılmadı",
  announce_gone: "Bu görüş artıq yoxdur: silinib, başlayıb və ya bitib.",
  announce_failed:
    "Bot icma kanalında yaza bilmədi. `/ayar view` ilə kanalı və botun oradakı icazələrini yoxla, sonra düyməni yenidən bas.",
};

const en: Record<keyof typeof az, string> = {
  denied: "Only bot admins can create a live session.",
  button: "Create a live session",

  modal_title: "Create a live session",
  title_label: "Name of the session",
  title_default: "What I'm working on",
  date_label: "Date (DD.MM.YYYY)",
  time_label: "Start time (Baku time)",
  time_hint: "For example, 20:00. The session is set to last one hour.",
  voice_label: "Voice channel",
  voice_hint: "Leave this empty if the session is somewhere else.",
  place_label: "Another place",
  place_hint: "A link or an address. Ignored if you chose a voice channel.",

  problem_title: "The session was not created",
  problem_date:
    "The date could not be read. Write it as day.month.year, for example {date}. The day must exist in the calendar.",
  problem_time:
    "The time could not be read. Write it like {time}, between 00:00 and 23:59.",
  problem_past: "This time has already passed. Choose one in the future.",
  problem_far:
    "This date is too far away. A session can be at most {max} days ahead.",
  problem_place:
    "The session has no place. Choose a voice channel or write another place.",
  problem_failed: "Discord did not accept the session. Try again in a moment.",
  missing_server:
    "The bot lacks this permission in the server: {permissions}. Give it to the bot's role in Server Settings → Roles, then try again.",
  missing_channel:
    "The bot lacks these permissions in {channel}: {permissions}. Give them to the bot's role in the channel settings, or choose another channel.",
  entered:
    "**What you entered**\nName: {title}\nDate: {date}\nTime: {time}\nPlace: {place}",

  created_title: "Session created",
  exists_title: "This session already exists",
  summary: "**{title}**\n{when}, {place}\n{url}",
  announce_offer:
    "If you like, the bot can post a short announcement in {channel}. Nobody is pinged.",
  announce_no_channel:
    "To have the bot announce it, set the community channel with `/ayar channel`.",
  announce_button: "Announce in the channel",

  announcement:
    "📅 **{title}**\n{when}, {place}\nIf you want to come, press “Interested” on the event: Discord will tell you when it starts.\n{url}",
  announced_title: "Announcement posted",
  announced: "It is here: {url}",
  announce_failed_title: "The announcement was not posted",
  announce_gone:
    "This session is no longer planned: it was deleted, has started or is over.",
  announce_failed:
    "The bot could not write in the community channel. Check the channel with `/ayar view` and the bot's permissions there, then press the button again.",
};

export const tLiveSession = createTranslator({ az, en });
