import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import type { ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { tAdmin } from "../i18n/admin.js";
import type { Lang } from "../i18n/translate.js";
import { aiStatus } from "../services/ai.js";
import { canMoveTodaysQuestion } from "../services/dailyQuestion.js";
import { syncAllRoles } from "../services/gamification.js";
import { isBotAdmin, mayOffer } from "../services/permissions.js";
import {
  addAdminUserId,
  DAILY_HOURS,
  envAdminIds,
  getAdminUserIds,
  getAllSettings,
  getDailyHour,
  getLang,
  removeAdminUserId,
  setSetting,
  SETTING_KEYS,
  TURNED_OFF,
} from "../services/settings.js";
import {
  CHANNEL_SPECS,
  channelProblem,
  countHiddenChannels,
  ensureSetup,
  ROLE_SPECS,
  specProblem,
} from "../services/setup.js";
import type { ChannelSpec, RoleSpec, SetupResult } from "../services/setup.js";
import type { SlashCommand } from "../types/index.js";
import {
  brandEmbed,
  errorEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
  listFields,
} from "../utils/embedBuilder.js";
import { clock } from "../utils/time.js";

type Command = ChatInputCommandInteraction<"cached">;

const CHANNEL_NAMES: Record<ChannelSpec["type"], string> = {
  daily: "Günün sualı / Daily question",
  coffee: "Coffee Roulette",
  leaderboard: "Liderlər / Leaderboard",
  welcome: "Yeni üzvlər / Welcome",
  community: "İcma / Community",
  admin_report: "Admin hesabatı / Admin report",
};

const ROLE_NAMES: Record<RoleSpec["type"], string> = {
  activ: "Active Member",
  veteran: "Veteran",
  elit: "Elite",
  ping_role: "Günün sualı bildirişi / Daily ping",
  greeter: "Qarşılayanlar / Greeters",
};

const toChoices = (names: Record<string, string>) =>
  Object.entries(names).map(([value, name]) => ({ name, value }));

const MAX_LISTED_ADMINS = 50;

async function view(interaction: Command, lang: Lang): Promise<EmbedBuilder> {
  const settings = await getAllSettings();
  const unset = `*${tAdmin(lang, "not_set")}*`;
  const { guild } = interaction;
  const line = (
    label: string,
    id: string,
    mention: string,
    findProblem: () => string | null,
  ) => {
    if (id === TURNED_OFF) return `${label}: *${tAdmin(lang, "turned_off")}*`;
    if (!id) return `${label}: ${unset}`;
    const problem = findProblem();
    return `${label}: ${mention}${problem ? `\n${problem}` : ""}`;
  };
  const channels = CHANNEL_SPECS.map((spec) => {
    const id = settings[spec.key];
    const label = tAdmin(lang, `channel_${spec.type}`);
    return line(label, id, `<#${id}>`, () => {
      const problem = channelProblem(guild, id, spec.private);
      return problem && tAdmin(lang, `channel_problem_${problem}`);
    });
  });
  const roles = ROLE_SPECS.map(({ type, key }) => {
    const id = settings[key];
    const label = tAdmin(lang, `role_${type}`);
    return line(label, id, `<@&${id}>`, () => {
      const role = guild.roles.cache.get(id);
      if (!role) return tAdmin(lang, "role_missing");
      const problem = specProblem(guild, { type }, role);
      if (problem) return `⚠️ ${tAdmin(lang, `role_problem_${problem}`)}`;
      const isEmpty = type === "greeter" && role.members.size === 0;
      return isEmpty ? tAdmin(lang, "greeters_none") : null;
    });
  });
  return brandEmbed(
    tAdmin(lang, "view_title"),
    tAdmin(lang, "view_hint"),
  ).addFields(
    ...listFields(tAdmin(lang, "view_channels"), channels),
    ...listFields(tAdmin(lang, "view_roles"), roles),
    {
      name: tAdmin(lang, "view_daily_hour"),
      value: clock(await getDailyHour()),
    },
    {
      name: tAdmin(lang, "view_language"),
      value: tAdmin(lang, "language_name"),
    },
    { name: tAdmin(lang, "view_ai"), value: tAdmin(lang, `ai_${aiStatus()}`) },
  );
}

async function setChannel(
  interaction: Command,
  lang: Lang,
): Promise<EmbedBuilder> {
  const type = interaction.options.getString("type", true);
  const channel = interaction.options.getChannel("channel", true, [
    ChannelType.GuildText,
  ]);
  const spec = CHANNEL_SPECS.find((candidate) => candidate.type === type);
  if (!spec) throw new Error(`Unknown channel type ${type}`);
  await setSetting(spec.key, channel.id);

  const lines = [
    tAdmin(lang, "channel_set", {
      label: tAdmin(lang, `channel_${spec.type}`),
      channel: `<#${channel.id}>`,
    }),
  ];
  const problem = channelProblem(interaction.guild, channel.id, spec.private);
  if (problem) lines.push(tAdmin(lang, `channel_problem_${problem}`));
  else if (type === "daily" && (await canMoveTodaysQuestion(channel.id))) {
    lines.push("", tAdmin(lang, "daily_can_move"));
  }
  return successEmbed(tAdmin(lang, "channel_set_title"), lines.join("\n"));
}

async function turnOff(
  interaction: Command,
  lang: Lang,
): Promise<EmbedBuilder> {
  const type = interaction.options.getString("type", true);
  const channel = CHANNEL_SPECS.find((spec) => spec.type === type);
  const role = ROLE_SPECS.find((spec) => spec.type === type);
  const spec = channel ?? role;
  if (!spec) throw new Error(`Unknown type ${type}`);
  await setSetting(spec.key, TURNED_OFF);
  return successEmbed(
    tAdmin(lang, "off_title"),
    channel
      ? tAdmin(lang, "channel_off", {
          label: tAdmin(lang, `channel_${channel.type}`),
        })
      : tAdmin(lang, "role_off", {
          label: tAdmin(
            lang,
            `role_${(role as (typeof ROLE_SPECS)[number]).type}`,
          ),
        }),
  );
}

async function setRole(
  interaction: Command,
  lang: Lang,
): Promise<EmbedBuilder> {
  const type = interaction.options.getString("type", true);
  const role = interaction.options.getRole("role", true);
  const setting = ROLE_SPECS.find((candidate) => candidate.type === type);
  if (!setting) throw new Error(`Unknown role type ${type}`);

  const problem =
    specProblem(interaction.guild, setting, role) ??
    (setting.type === "greeter" || mayOffer(interaction, role)
      ? null
      : "private");
  if (problem) {
    return warningEmbed(
      tAdmin(lang, "role_refused_title"),
      tAdmin(lang, `role_problem_${problem}`),
    );
  }
  await setSetting(setting.key, role.id);
  return successEmbed(
    tAdmin(lang, "role_set_title"),
    tAdmin(lang, "role_set", {
      label: tAdmin(lang, `role_${setting.type}`),
      role: `<@&${role.id}>`,
    }),
  );
}

function setupLine(result: SetupResult, lang: Lang): string {
  const isChannel = result.kind === "channel";
  const label = isChannel
    ? tAdmin(lang, `channel_${result.type}`)
    : tAdmin(lang, `role_${result.type}`);
  const target = isChannel ? `<#${result.id}>` : `<@&${result.id}>`;
  if (result.status === "no_permission") {
    return tAdmin(lang, isChannel ? "setup_no_channels" : "setup_no_roles", {
      label,
    });
  }
  const line = tAdmin(lang, `setup_${result.status}`, { label, target });
  if (!result.problem) return line;
  const problem =
    result.kind === "role"
      ? `⚠️ ${tAdmin(lang, `role_problem_${result.problem}`)}`
      : tAdmin(lang, `channel_problem_${result.problem}`);
  return `${line}\n${problem}`;
}

async function setup(interaction: Command, lang: Lang): Promise<EmbedBuilder> {
  const results = await ensureSetup(interaction.guild, "all", lang);
  const lines = results.map((result) => setupLine(result, lang));
  const madePrivateChannel = results.some(
    ({ type, status }) => type === "admin_report" && status === "created",
  );
  if (madePrivateChannel) lines.push("", tAdmin(lang, "setup_private_note"));
  if (results.some(({ status }) => status === "created")) {
    lines.push("", tAdmin(lang, "setup_created_note"));
  }
  if (countHiddenChannels(interaction.guild) > 0) {
    lines.push("", tAdmin(lang, "setup_hidden_note"));
  }
  lines.push("", tAdmin(lang, "setup_next"));
  return infoEmbed(tAdmin(lang, "setup_title"), lines.join("\n"));
}

async function listAdmins(lang: Lang): Promise<EmbedBuilder> {
  const ids = await getAdminUserIds();
  const lines = ids.slice(0, MAX_LISTED_ADMINS).map((id) => `<@${id}>`);
  if (ids.length > MAX_LISTED_ADMINS) {
    lines.push(`+${ids.length - MAX_LISTED_ADMINS}`);
  }
  return brandEmbed(
    tAdmin(lang, "admins_title"),
    lines.join("\n") || tAdmin(lang, "admins_none"),
  );
}

async function manageAdmins(
  interaction: Command,
  lang: Lang,
): Promise<EmbedBuilder> {
  const action = interaction.options.getString("action", true);
  if (action === "list") return listAdmins(lang);

  // Admins added by command may not add others, so access cannot spread.
  const mayManage =
    interaction.memberPermissions.has(PermissionFlagsBits.Administrator) ||
    envAdminIds().includes(interaction.user.id);
  if (!mayManage) {
    return errorEmbed(
      tAdmin(lang, "denied_title"),
      tAdmin(lang, "denied_admins"),
    );
  }

  const target = interaction.options.getUser("user");
  const unchanged = (
    reason:
      "admins_user_missing" | "admins_bot" | "admins_env" | "admins_not_listed",
  ) =>
    warningEmbed(
      tAdmin(lang, "admins_failed_title"),
      tAdmin(lang, reason, { user: `<@${target?.id}>` }),
    );
  if (!target) return unchanged("admins_user_missing");
  if (action === "add") {
    if (target.bot) return unchanged("admins_bot");
    await addAdminUserId(target.id);
  } else {
    if (envAdminIds().includes(target.id)) return unchanged("admins_env");
    if (!(await getAdminUserIds()).includes(target.id)) {
      return unchanged("admins_not_listed");
    }
    await removeAdminUserId(target.id);
  }
  return successEmbed(
    tAdmin(lang, "admins_title"),
    tAdmin(lang, action === "add" ? "admins_added" : "admins_removed", {
      user: `<@${target.id}>`,
    }),
  );
}

async function setLanguage(interaction: Command): Promise<EmbedBuilder> {
  const chosen: Lang =
    interaction.options.getString("language", true) === "en" ? "en" : "az";
  await setSetting(SETTING_KEYS.language, chosen);
  return successEmbed(
    tAdmin(chosen, "language_set_title"),
    tAdmin(chosen, "language_set"),
  );
}

async function setDailyHour(
  interaction: Command,
  lang: Lang,
): Promise<EmbedBuilder> {
  const hour = interaction.options.getInteger("hour", true);
  await setSetting(SETTING_KEYS.dailyQuestionHour, String(hour));
  return successEmbed(
    tAdmin(lang, "daily_hour_title"),
    tAdmin(lang, "daily_hour_set", { time: clock(hour) }),
  );
}

const SUBCOMMANDS: Record<
  string,
  (interaction: Command, lang: Lang) => Promise<EmbedBuilder>
> = {
  view,
  channel: setChannel,
  off: turnOff,
  role: setRole,
  setup,
  admin: manageAdmins,
  "daily-hour": setDailyHour,
  language: setLanguage,
};

export const ayarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("ayar")
    .setDescription("Bot tənzimləmələri / Bot settings (admin)")
    .addSubcommand((sub) =>
      sub
        .setName("view")
        .setDescription("Cari tənzimləmələr / Show current settings"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("channel")
        .setDescription("Kanal təyin et / Set a channel")
        .addStringOption((opt) =>
          opt
            .setName("type")
            .setDescription("Hansı kanal? / Which channel?")
            .setRequired(true)
            .addChoices(...toChoices(CHANNEL_NAMES)),
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Kanalı seç / Select a channel")
            .setRequired(true)
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("off")
        .setDescription("Bir funksiyanı söndür / Turn a feature off")
        .addStringOption((opt) =>
          opt
            .setName("type")
            .setDescription("Hansı kanal və ya rol? / Which channel or role?")
            .setRequired(true)
            .addChoices(...toChoices(CHANNEL_NAMES), ...toChoices(ROLE_NAMES)),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("role")
        .setDescription("Rol təyin et / Set a role")
        .addStringOption((opt) =>
          opt
            .setName("type")
            .setDescription("Hansı rol? / Which role?")
            .setRequired(true)
            .addChoices(...toChoices(ROLE_NAMES)),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Rolu seç / Select a role")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Çatışmayan kanal və rolları yarat / Create missing channels and roles",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("admin")
        .setDescription("Bot adminləri / Manage bot admins")
        .addStringOption((opt) =>
          opt
            .setName("action")
            .setDescription("Əməliyyat / Action")
            .setRequired(true)
            .addChoices(
              { name: "Siyahı / List", value: "list" },
              { name: "Əlavə et / Add", value: "add" },
              { name: "Sil / Remove", value: "remove" },
            ),
        )
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription(
              "Üzv (əlavə etmək və ya silmək üçün) / Member (to add or remove)",
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("daily-hour")
        .setDescription(
          "Günün sualının saatı / When the daily question is posted",
        )
        .addIntegerOption((opt) =>
          opt
            .setName("hour")
            .setDescription("Saat (8-20) / Hour (8-20)")
            .setRequired(true)
            .setMinValue(DAILY_HOURS.min)
            .setMaxValue(DAILY_HOURS.max),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("language")
        .setDescription("Botun dili / Bot language")
        .addStringOption((opt) =>
          opt
            .setName("language")
            .setDescription("Dil / Language")
            .setRequired(true)
            .addChoices(
              { name: "Azərbaycan dili", value: "az" },
              { name: "English", value: "en" },
            ),
        ),
    ) as SlashCommandBuilder,

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    // Setup makes many Discord requests, so every subcommand defers.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const lang = await getLang();
    if (!(await isBotAdmin(interaction))) {
      await interaction.editReply({
        embeds: [
          errorEmbed(tAdmin(lang, "denied_title"), tAdmin(lang, "denied_body")),
        ],
      });
      return;
    }
    const subcommand = interaction.options.getSubcommand();
    const embed = await SUBCOMMANDS[subcommand](interaction, lang);
    await interaction.editReply({ embeds: [embed] });
    // Members may have reached a level before its role was chosen.
    if (subcommand === "role" || subcommand === "setup") {
      await syncAllRoles(interaction.guild);
    }
  },
};
