import { SlashCommandBuilder, ChannelType } from "discord.js";
import type { ChatInputCommandInteraction, Guild } from "discord.js";
import type { SlashCommand } from "../types";
import {
  getAllSettings,
  setSetting,
  getAdminUserIds,
  addAdminUserId,
  removeAdminUserId,
  SETTING_KEYS,
} from "../services/settings";
import {
  successEmbed,
  errorEmbed,
  warningEmbed,
  infoEmbed,
  brandEmbed,
} from "../utils/embedBuilder";
import { replyWithError } from "../utils/errorHandler";
import { USER_FACING_ERRORS } from "../utils/constants";
import { isAdmin } from "../utils/permissions";
import { setupGuild } from "../services/setup";

const CHANNEL_OPTIONS = [
  { value: "daily", label: "Günün sualı", key: SETTING_KEYS.dailyQuestionChannelId },
  { value: "coffee", label: "Coffee Roulette", key: SETTING_KEYS.coffeeRouletteChannelId },
  { value: "leaderboard", label: "Liderlər", key: SETTING_KEYS.leaderboardChannelId },
] as const;

const ROLE_OPTIONS = [
  { value: "activ", label: "Aktiv Üzv", key: SETTING_KEYS.activMemberRoleId },
  { value: "veteran", label: "Veteran", key: SETTING_KEYS.veteranRoleId },
  { value: "elit", label: "Elit", key: SETTING_KEYS.elitRoleId },
  { value: "ping_role", label: "Gündəlik ping", key: SETTING_KEYS.pingRoleId },
] as const;

export const ayarCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("ayar")
    .setDescription("Bot ayarları — kanallar və rollar (admin) / Bot settings")
    .addSubcommand((sub) =>
      sub.setName("view").setDescription("Cari ayarlara bax / Show settings"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("channel")
        .setDescription("Kanal təyin et / Set a channel")
        .addStringOption((opt) =>
          opt
            .setName("type")
            .setDescription("Hansı kanal?")
            .setRequired(true)
            .addChoices(
              { name: "Günün sualı / Daily Question", value: "daily" },
              { name: "Coffee Roulette", value: "coffee" },
              { name: "Liderlər / Leaderboard", value: "leaderboard" },
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Kanalı seç")
            .setRequired(true)
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("role")
        .setDescription("Rol təyin et / Set a role")
        .addStringOption((opt) =>
          opt
            .setName("type")
            .setDescription("Hansı rol?")
            .setRequired(true)
            .addChoices(
              { name: "Aktiv Üzv / Active Member", value: "activ" },
              { name: "Veteran", value: "veteran" },
              { name: "Elit / Elite", value: "elit" },
              { name: "Gündəlik ping / Daily Ping", value: "ping_role" },
            ),
        )
        .addRoleOption((opt) =>
          opt.setName("role").setDescription("Rolu seç").setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription("Çatışmayan kanal və rolları yarat / Create what is missing"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("admin")
        .setDescription("Adminləri idarə et / Manage admins")
        .addStringOption((opt) =>
          opt
            .setName("action")
            .setDescription("Əməliyyat")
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
            .setDescription("İstifadəçi (əlavə/silmək üçün)")
            .setRequired(false),
        ),
    ) as SlashCommandBuilder,
  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      if (!interaction.guild) {
        await interaction.reply({
          embeds: [warningEmbed("Yalnız serverdə", USER_FACING_ERRORS.serverOnly)],
          ephemeral: true,
        });
        return;
      }

      if (!(await isAdmin(interaction))) {
        await interaction.reply({
          embeds: [errorEmbed("İcazə yoxdur", USER_FACING_ERRORS.noPermission)],
          ephemeral: true,
        });
        return;
      }

      const sub = interaction.options.getSubcommand();

      switch (sub) {
        case "view":
          await handleView(interaction);
          break;
        case "channel":
          await handleSetChannel(interaction);
          break;
        case "role":
          await handleSetRole(interaction);
          break;
        case "setup":
          await handleAutoCreate(interaction);
          break;
        case "admin":
          await handleAdmin(interaction);
          break;
        default:
          await interaction.reply({
            embeds: [errorEmbed("Naməlum əmr", USER_FACING_ERRORS.generic)],
            ephemeral: true,
          });
      }
    } catch (error) {
      await replyWithError(interaction, "ayarCommand", error);
    }
  },
};

async function handleView(interaction: ChatInputCommandInteraction): Promise<void> {
  const settings = await getAllSettings();

  const fmt = (val: string): string => (val ? `<#${val}>` : "❌ Təyin olunmayıb");
  const fmtRole = (val: string): string => (val ? `<@&${val}>` : "❌ Təyin olunmayıb");

  const embed = brandEmbed("⚙️ Bot ayarları")
    .addFields(
      { name: "📅 Günün sualı kanalı", value: fmt(settings.DAILY_QUESTION_CHANNEL_ID), inline: true },
      { name: "☕ Coffee Roulette kanalı", value: fmt(settings.COFFEE_ROULETTE_CHANNEL_ID), inline: true },
      { name: "🏆 Liderlər kanalı", value: fmt(settings.LEADERBOARD_CHANNEL_ID), inline: true },
      { name: "🟢 Aktiv Üzv", value: fmtRole(settings.ACTIV_MEMBER_ROLE_ID), inline: true },
      { name: "🔵 Veteran", value: fmtRole(settings.VETERAN_ROLE_ID), inline: true },
      { name: "🟣 Elit", value: fmtRole(settings.ELIT_ROLE_ID), inline: true },
      { name: "🔔 Gündəlik ping rolu", value: fmtRole(settings.PING_ROLE_ID), inline: true },
    )
    .addFields({
      name: "Dəyişmək üçün",
      value: [
        "`/ayar channel` — kanal təyin et",
        "`/ayar role` — rol təyin et",
        "`/ayar setup` — çatışmayanları avtomatik yarat",
      ].join("\n"),
      inline: false,
    });

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleSetChannel(interaction: ChatInputCommandInteraction): Promise<void> {
  const tip = interaction.options.getString("type", true);
  const channel = interaction.options.getChannel("channel", true);

  const opt = CHANNEL_OPTIONS.find((c) => c.value === tip);
  if (!opt) {
    await interaction.reply({
      embeds: [errorEmbed("Yanlış seçim", "Naməlum kanal növü.")],
      ephemeral: true,
    });
    return;
  }

  await setSetting(opt.key, channel.id);
  await interaction.reply({
    embeds: [successEmbed("Kanal təyin olundu", `**${opt.label}** kanalı: ${channel}`)],
    ephemeral: true,
  });
}

async function handleSetRole(interaction: ChatInputCommandInteraction): Promise<void> {
  const tip = interaction.options.getString("type", true);
  const role = interaction.options.getRole("role", true);
  const guild = interaction.guild as Guild;

  const opt = ROLE_OPTIONS.find((r) => r.value === tip);
  if (!opt) {
    await interaction.reply({
      embeds: [errorEmbed("Yanlış seçim", "Naməlum rol növü.")],
      ephemeral: true,
    });
    return;
  }

  // Catch the mistakes that would otherwise fail silently later, when a member levels up.
  if (role.id === guild.id || role.managed) {
    await interaction.reply({
      embeds: [errorEmbed("Bu rol istifadə oluna bilməz", "@everyone və ya bot/inteqrasiya rolları təyin edilə bilməz.")],
      ephemeral: true,
    });
    return;
  }
  const me = guild.members.me;
  const botTop = me?.roles.highest.position ?? 0;
  const warning =
    role.position >= botTop
      ? "\n\n⚠️ Bu rol botun ən yüksək rolundan yuxarıdadır — bot onu verə bilməyəcək. Server ayarlarında botun rolunu bu roldan yuxarı qaldır."
      : "";

  await setSetting(opt.key, role.id);
  await interaction.reply({
    embeds: [successEmbed("Rol təyin olundu", `**${opt.label}** rolu: ${role}${warning}`)],
    ephemeral: true,
  });
}

async function handleAutoCreate(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const results = await setupGuild(interaction.guild as Guild);
  const embed = infoEmbed("Quraşdırma tamamlandı")
    .setDescription(results.join("\n"))
    .addFields({
      name: "Növbəti addım",
      value:
        "`/ayar view` ilə yoxla. Gündəlik ping üçün rol istəyirsənsə: `/ayar role type:Daily Ping`.\n" +
        "Bu əmri təkrar işlətmək təhlükəsizdir — mövcud olanlar yenidən yaradılmır.",
      inline: false,
    });
  await interaction.editReply({ embeds: [embed] });
}

async function handleAdmin(interaction: ChatInputCommandInteraction): Promise<void> {
  const action = interaction.options.getString("action", true);

  if (action === "list") {
    const ids = await getAdminUserIds();
    const lines =
      ids.length > 0
        ? ids.map((id) => `<@${id}>`).join("\n")
        : "Siyahıda admin yoxdur. (Discord-da Administrator icazəsi olanlar onsuz da admin sayılır.)";
    await interaction.reply({ embeds: [brandEmbed("Adminlər", lines)], ephemeral: true });
    return;
  }

  const targetUser = interaction.options.getUser("user");
  if (!targetUser) {
    await interaction.reply({
      embeds: [errorEmbed("İstifadəçi seçilməyib", "`user` sahəsində bir istifadəçi seç.")],
      ephemeral: true,
    });
    return;
  }

  if (action === "add") {
    await addAdminUserId(targetUser.id);
    await interaction.reply({
      embeds: [successEmbed("Admin əlavə olundu", `${targetUser} artıq admindir.`)],
      ephemeral: true,
    });
    return;
  }

  if (action === "remove") {
    const envIds = (process.env.ADMIN_USER_IDS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (envIds.includes(targetUser.id)) {
      await interaction.reply({
        embeds: [
          warningEmbed(
            "Silmək olmur",
            `${targetUser} \`.env\` faylında (ADMIN_USER_IDS) təyin olunub. Silmək üçün oradan çıxart.`,
          ),
        ],
        ephemeral: true,
      });
      return;
    }
    await removeAdminUserId(targetUser.id);
    await interaction.reply({
      embeds: [successEmbed("Admin silindi", `${targetUser} artıq admin deyil.`)],
      ephemeral: true,
    });
  }
}
