import { EmbedBuilder, type ColorResolvable } from "discord.js";
import {
  COFFEE_ROULETTE_POINTS,
  DAILY_PARTICIPATION_POINTS,
  DAILY_QUESTION_HOUR_LABEL,
  ROLE_DEFAULT_NAMES,
  ROLE_THRESHOLDS,
  THANKS_DAILY_LIMIT,
  THANKS_POINTS,
  XP_VALUES,
} from "./constants";
import { formatDayKey } from "./time";

const BRAND_COLOR: ColorResolvable = 0x57f287;
const ERROR_COLOR: ColorResolvable = 0xed4245;
const WARNING_COLOR: ColorResolvable = 0xfeeb56;
const INFO_COLOR: ColorResolvable = 0x5865f2;
const CELEBRATION_COLOR: ColorResolvable = 0xf1c40f;

const FOOTER_TEXT = "Azedev OS";

function baseEmbed(color: ColorResolvable): EmbedBuilder {
  return new EmbedBuilder().setColor(color).setFooter({ text: FOOTER_TEXT }).setTimestamp();
}

export function successEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR).setTitle(`✅ ${title}`);
  if (description) embed.setDescription(description);
  return embed;
}

export function errorEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(ERROR_COLOR).setTitle(`❌ ${title}`);
  if (description) embed.setDescription(description);
  return embed;
}

export function warningEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(WARNING_COLOR).setTitle(`⚠️ ${title}`);
  if (description) embed.setDescription(description);
  return embed;
}

export function infoEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(INFO_COLOR).setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

export function brandEmbed(title: string, description?: string): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR).setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

/** Short, concrete list of how to earn — shown wherever someone might feel lost. */
export const HOW_TO_EARN = [
  `🙏 Kömək etdiyin biri sənə təşəkkür edəndə — **+${THANKS_POINTS} AzC**, +${XP_VALUES.thanksReceived} XP`,
  `📅 Günün sualına cavab — **+${DAILY_PARTICIPATION_POINTS} AzC**, +${XP_VALUES.dailyParticipation} XP`,
  `☕ Coffee Roulette görüşü — **+${COFFEE_ROULETTE_POINTS} AzC**, +${XP_VALUES.coffeeRoulette} XP`,
  `💬 Söhbətdə iştirak — +${XP_VALUES.message} XP (dəqiqədə bir dəfə)`,
].join("\n");

export function profileEmbed(fields: {
  username: string;
  isSelf: boolean;
  azcPoints: number;
  level: number;
  progressCurrent: number;
  progressNeeded: number;
  progressBar: string;
  nextMilestone: { name: string; level: number } | null;
  rank: number | null;
  weeklyPoints: number;
  thanksReceived: number;
  dailyAnswers: number;
  coffeeMeetings: number;
  lastActive: Date | null;
  avatarURL?: string;
  isNew: boolean;
}): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR).setTitle(`👤 ${fields.username}`);

  if (fields.isNew) {
    embed.setDescription(
      fields.isSelf
        ? "Hələ ki burada yenisən — bu tamamilə normaldır. Başlamaq üçün ən asan yollar:\n\n" +
            HOW_TO_EARN
        : "Bu istifadəçi hələ heç bir aktivlik qazanmayıb.",
    );
  }

  embed.addFields(
    { name: "AzC Points", value: `**${fields.azcPoints}**`, inline: true },
    { name: "Bu həftə", value: `+${fields.weeklyPoints} AzC`, inline: true },
    {
      name: "Sıralama",
      value: fields.rank !== null ? `#${fields.rank}` : "—",
      inline: true,
    },
    {
      name: `Səviyyə ${fields.level}`,
      value:
        `${fields.progressBar}\n` +
        `Növbəti səviyyəyə **${fields.progressNeeded - fields.progressCurrent} XP** qalıb ` +
        `(${fields.progressCurrent}/${fields.progressNeeded})`,
      inline: false,
    },
  );

  if (fields.nextMilestone) {
    embed.addFields({
      name: "Növbəti rol",
      value: `**${fields.nextMilestone.name}** — səviyyə ${fields.nextMilestone.level}`,
      inline: false,
    });
  }

  if (!fields.isNew) {
    embed.addFields({
      name: "Töhfələr",
      value:
        `🙏 ${fields.thanksReceived} təşəkkür · ` +
        `📅 ${fields.dailyAnswers} cavab · ` +
        `☕ ${fields.coffeeMeetings} görüş`,
      inline: false,
    });
  }

  if (fields.lastActive) {
    embed.addFields({
      name: "Son aktivlik",
      value: `<t:${Math.floor(fields.lastActive.getTime() / 1000)}:R>`,
      inline: true,
    });
  }

  if (fields.avatarURL) embed.setThumbnail(fields.avatarURL);
  return embed;
}

export function leaderboardEmbed(params: {
  period: "week" | "all";
  entries: { rank: number; discordId: string; points: number; level: number }[];
  page: number;
  totalPages: number;
  viewer: { rank: number | null; points: number; gapToNext: number | null };
}): EmbedBuilder {
  const title =
    params.period === "week" ? "🏆 Həftənin liderləri (son 7 gün)" : "🏆 Ümumi liderlər";
  const embed = baseEmbed(BRAND_COLOR).setTitle(title);

  if (params.entries.length === 0) {
    embed.setDescription(
      (params.period === "week"
        ? "Bu həftə hələ heç kim xal qazanmayıb — ilk sən ol.\n\n"
        : "Hələ heç kim xal qazanmayıb — ilk sən ol.\n\n") + HOW_TO_EARN,
    );
    return embed;
  }

  const lines = params.entries.map((e) => {
    const medal = e.rank === 1 ? "🥇" : e.rank === 2 ? "🥈" : e.rank === 3 ? "🥉" : `**#${e.rank}**`;
    return `${medal} <@${e.discordId}> — ${e.points} AzC · səviyyə ${e.level}`;
  });
  embed.setDescription(lines.join("\n"));

  // Always show the viewer where they stand, even if they're not on this page.
  let viewerLine: string;
  if (params.viewer.rank === null) {
    viewerLine =
      params.period === "week"
        ? "Bu həftə hələ xalın yoxdur. Bir cavab və ya bir köməklə siyahıya düşə bilərsən."
        : "Hələ xalın yoxdur. Kiməsə kömək et və ya günün sualına cavab ver.";
  } else if (params.viewer.gapToNext !== null && params.viewer.gapToNext > 0) {
    viewerLine = `Sən **#${params.viewer.rank}** yerdəsən (${params.viewer.points} AzC). Bir pillə yuxarı qalxmaq üçün **${params.viewer.gapToNext} AzC** lazımdır.`;
  } else {
    viewerLine = `Sən **#${params.viewer.rank}** yerdəsən (${params.viewer.points} AzC).`;
  }
  embed.addFields({ name: "Sənin yerin", value: viewerLine, inline: false });

  embed.setFooter({
    text: `${FOOTER_TEXT} · Səhifə ${params.page}/${params.totalPages}`,
  });
  return embed;
}

export function dailyQuestionEmbed(question: string, dayKey: Date): EmbedBuilder {
  return baseEmbed(BRAND_COLOR)
    .setTitle("📅 Günün sualı")
    .setDescription(`**${question}**`)
    .addFields({
      name: "Necə iştirak etmək olar?",
      value:
        "Aşağıdakı müzakirə thread-inə və ya bu kanala öz fikrini yaz. " +
        `İlk cavabın üçün **+${DAILY_PARTICIPATION_POINTS} AzC** və **+${XP_VALUES.dailyParticipation} XP** alırsan. ` +
        "Düzgün və ya yanlış cavab yoxdur — təcrübən maraqlıdır.",
      inline: false,
    })
    .setFooter({ text: `${FOOTER_TEXT} · ${formatDayKey(dayKey)}` });
}

export function coffeeRouletteEmbed(groups: string[][], week: string): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR).setTitle(`☕ Coffee Roulette — ${week}`);

  if (groups.length === 0) {
    embed.setDescription(
      "Bu həftə cüt yaratmaq üçün kifayət qədər iştirakçı olmadı. Gələn cümə yenidən cəhd edəcəyik.",
    );
    return embed;
  }

  const lines = groups.map((g, i) => `${i + 1}. ${g.map((id) => `<@${id}>`).join(" ↔️ ")}`);

  embed.setDescription(
    "Bu həftənin təsadüfi cütləri hazırdır. Məqsəd sadədir: 15–30 dəqiqəlik söhbət " +
      "(səsli və ya yazılı) — nə üzərində işlədiyinizi, nə öyrəndiyinizi danışın.\n\n" +
      "**Necə başlamaq olar?** Cütünə DM yaz: \"Salam! Bu həftə 20 dəqiqəlik söhbətə vaxtın olar?\"",
  );
  // Embed fields are capped at 1024 chars — split long lists across several fields.
  const chunks: string[] = [];
  let buf = "";
  for (const line of lines) {
    if (buf.length + line.length + 1 > 1024) {
      chunks.push(buf);
      buf = "";
    }
    buf += (buf ? "\n" : "") + line;
  }
  if (buf) chunks.push(buf);
  // Whole embed is capped at 6000 chars; everyone is still pinged in the message content.
  chunks.slice(0, 4).forEach((chunk, i) =>
    embed.addFields({ name: i === 0 ? "Cütlər" : "\u200b", value: chunk, inline: false }),
  );

  embed.addFields(
    {
      name: "Görüşdünüz?",
      value: `Aşağıdakı **"Görüşdük"** düyməsini sıxın — hər ikiniz **+${COFFEE_ROULETTE_POINTS} AzC** və **+${XP_VALUES.coffeeRoulette} XP** alırsınız.`,
      inline: false,
    },
    {
      name: "İstəmirsən?",
      value: "Problem deyil. **\"Növbəti həftələrdən çıx\"** düyməsi ilə və ya `/preferences` ilə istənilən vaxt çıxa bilərsən.",
      inline: false,
    },
  );
  return embed;
}

export function levelUpEmbed(params: {
  userId: string;
  level: number;
  newRoleId: string | null;
  nextMilestone: { name: string; level: number } | null;
}): EmbedBuilder {
  const lines = [`🎉 <@${params.userId}> yeni səviyyəyə qalxdı: **Səviyyə ${params.level}**`];
  if (params.newRoleId) {
    lines.push(`Yeni rol açıldı: <@&${params.newRoleId}>`);
  }
  if (params.nextMilestone) {
    lines.push(
      `Növbəti hədəf: **${params.nextMilestone.name}** (səviyyə ${params.nextMilestone.level}).`,
    );
  }
  return baseEmbed(CELEBRATION_COLOR).setDescription(lines.join("\n"));
}

export function roleName(key: keyof typeof ROLE_DEFAULT_NAMES): string {
  return ROLE_DEFAULT_NAMES[key];
}

export function helpEmbed(isAdminUser: boolean): EmbedBuilder {
  const embed = baseEmbed(BRAND_COLOR)
    .setTitle("Azedev OS — Kömək / Help")
    .setDescription(
      "Azedev icması üçün bot: kömək edənləri görünən edir, insanları bir-biri ilə tanış edir.\n" +
        "A community bot that makes helpers visible and connects people.",
    )
    .addFields(
      {
        name: "🚀 Haradan başlamalı? / Where to start?",
        value: [
          "1. `/profile` — öz vəziyyətinə bax / see your stats",
          "2. Günün sualına cavab yaz / answer today's question (`/daily`)",
          "3. Kimsə sənə kömək etdi? `/thanks @user` / someone helped you? thank them",
        ].join("\n"),
        inline: false,
      },
      {
        name: "📱 Əmrlər / Commands",
        value: [
          "`/profile [user]` — Profil, səviyyə, irəliləyiş / Profile & progress",
          "`/leaderboard [period]` — Həftəlik və ümumi liderlər / Weekly & all-time",
          "`/daily` — Günün sualı / Daily question",
          "`/thanks @user [səbəb]` — Təşəkkür et / Thank someone",
          "`/preferences` — Bildirişlər, Coffee Roulette / Notifications & opt-outs",
          "`!thanks @user` — və ya mesaja reply edib `!thanks` / or reply with `!thanks`",
        ].join("\n"),
        inline: false,
      },
      {
        name: "⭐ Xal necə qazanılır? / How to earn",
        value: HOW_TO_EARN,
        inline: false,
      },
      {
        name: "🎖️ Rollar / Roles",
        value:
          `Səviyyə ${ROLE_THRESHOLDS.activ} → **${ROLE_DEFAULT_NAMES.activ}**, ` +
          `${ROLE_THRESHOLDS.veteran} → **${ROLE_DEFAULT_NAMES.veteran}**, ` +
          `${ROLE_THRESHOLDS.elit} → **${ROLE_DEFAULT_NAMES.elit}**`,
        inline: false,
      },
      {
        name: "🗓️ Ritm / Schedule",
        value: [
          `• Günün sualı hər gün ${DAILY_QUESTION_HOUR_LABEL} / Daily question every day`,
          "• Coffee Roulette hər cümə 12:00 / Every Friday",
          "• Həftəlik liderlər bazar ertəsi / Weekly leaders on Monday",
          `• Təşəkkür limiti: gündə ${THANKS_DAILY_LIMIT} / Thanks limit: ${THANKS_DAILY_LIMIT} per day`,
        ].join("\n"),
        inline: false,
      },
    );

  if (isAdminUser) {
    embed.addFields({
      name: "🛠️ Admin",
      value: [
        "`/ayar view` — Ayarlara bax / View settings",
        "`/ayar channel` · `/ayar role` — Kanal/rol təyin et / Set channel/role",
        "`/ayar setup` — Çatışmayanları yarat / Create what's missing",
        "`/ayar admin` — Adminlər / Manage admins",
        "`/daily action:trigger` — Sualı indi paylaş / Post question now",
        "`/notify` — Duyuru / Announcement",
      ].join("\n"),
      inline: false,
    });
  }
  return embed;
}
