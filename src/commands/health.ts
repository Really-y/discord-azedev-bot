import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type {
  APIEmbedField,
  ActionRowBuilder,
  ButtonBuilder,
  EmbedBuilder,
  Guild,
} from "discord.js";
import { newSessionButton } from "../components/liveSession.js";
import { formatAverage } from "../components/pulse.js";
import {
  LIFECYCLE_STAGES,
  MIN_HISTORY_DAYS,
  PERIOD_DAYS,
  POSTING_WINDOW_HOURS,
  betterDailyHour,
  canJudge,
  heatStrip,
  planWeek,
  strengths,
  weekDrops,
  suggestsLiveSession,
} from "../domain/health.js";
import type {
  Figure,
  FollowUp,
  HealthReport,
  Plan,
  RuleFigure,
  RuleKey,
  Value,
} from "../domain/health.js";
import { isPulseDimension, pulseLevel } from "../domain/pulse.js";
import { tHealth } from "../i18n/health.js";
import { tPulse } from "../i18n/pulse.js";
import type { Lang } from "../i18n/translate.js";
import { loadCommunityHealth, thanksSince } from "../services/health.js";
import { isBotAdmin } from "../services/permissions.js";
import { findOverlooked, MAX_OVERLOOKED } from "../services/waitingMessages.js";
import { topicLabel, topicsWithoutHelper } from "../services/helpers.js";
import type { HelpTopic } from "../domain/helpTopics.js";
import {
  DAILY_HOURS,
  getChannelIds,
  getDailyHour,
  getGreeterRoleId,
  getLang,
} from "../services/settings.js";
import type { SlashCommand } from "../types/index.js";
import { brandEmbed, infoEmbed } from "../utils/embedBuilder.js";
import { messageUrl } from "../utils/text.js";
import { clock, dayKey, dayKeyToDate, weekNumber } from "../utils/time.js";

export interface HealthView {
  report: HealthReport;
  plan: Plan;
  /** Channel and role IDs that the steps point to, "" when not set. */
  places: Record<"welcome" | "community" | "daily" | "greeters", string>;
  /** Without the weekly report no step is remembered. */
  hasWeeklyReport: boolean;
  dailyHour: number;
  /** Links to messages that nobody has answered for a day. */
  overlooked: { url: string; isNewcomer: boolean; helpersAsked: boolean }[];
  /** Thanks since the step to thank more was given; 0 when it is another one. */
  thanksSoFar: number;
  /** What they ask about and nobody has offered to help with. */
  uncoveredTopics: HelpTopic[];
}

type Format = (value: number, lang: Lang) => string;

const percent: Format = (value) => `${Math.round(value * 100)}%`;
const count: Format = (value) => String(Math.round(value));
const minutes: Format = (value, lang) =>
  value < 90
    ? tHealth(lang, "minutes", { value: Math.round(value) })
    : tHealth(lang, "hours", { value: formatAverage(lang, value / 60) });

const FORMATS: Record<RuleKey, Format> = {
  weekly_drop: count,
  first_reply_rate: percent,
  first_reply_time: minutes,
  activation: percent,
  retention: percent,
  // In words: with few votes the exact average would tell what someone answered.
  pulse_low: (value, lang) => tPulse(lang, `level_${pulseLevel(value)}`),
  concentration: percent,
  cooling: percent,
  daily_question: percent,
  stickiness: percent,
  // Nobody gives a tenth of a thank-you.
  helping: (value, lang) => formatAverage(lang, 10 * value),
};

/** Limits are shown in words: as a percentage they would give the group size away. */
function show(lang: Lang, value: Value, format: Format): string {
  if (typeof value === "number") return format(value, lang);
  return tHealth(lang, "atMost" in value ? "under_five" : "all_but_few");
}

/** The current value of a rule's figure, with what it takes to read it. */
function showNow(
  lang: Lang,
  report: HealthReport,
  { key, value: shown }: RuleFigure,
): string {
  const value = show(lang, shown, FORMATS[key]);
  if (key === "weekly_drop" && typeof report.usualActive === "number") {
    const usual = Math.round(report.usualActive);
    return tHealth(lang, "with_usual", { value, usual });
  }
  if (key === "weekly_drop" && typeof report.lastWeekActive === "number") {
    const last = report.lastWeekActive;
    return tHealth(lang, "with_last_week", { value, last });
  }
  const question = report.pulse?.dimension;
  if (key === "pulse_low" && isPulseDimension(question)) {
    return tHealth(lang, "pulse_question", {
      value,
      question: tPulse(lang, `name_${question}`),
    });
  }
  return value;
}

function label(lang: Lang, key: RuleKey, report: HealthReport): string {
  return tHealth(lang, `label_${key}`, { people: report.concentrationPeople });
}

/** Where to move the daily question to, "" when its hour is fine. */
function hourHint(
  lang: Lang,
  { report, dailyHour, places }: HealthView,
): string {
  if (!places.daily) return "";
  const better = betterDailyHour(report, dailyHour, DAILY_HOURS);
  return better === null
    ? ""
    : tHealth(lang, "hour_hint", { now: clock(dailyHour), hour: better });
}

function hoursText(lang: Lang, view: HealthView): string {
  const { hours, bestHour } = view.report;
  if (!hours || bestHour === null) return "";
  return [
    "```",
    "00    06    12    18",
    heatStrip(hours),
    "```",
    tHealth(lang, "best_window", {
      from: clock(bestHour),
      to: clock(bestHour + POSTING_WINDOW_HOURS),
    }),
    hourHint(lang, view),
  ]
    .join("\n")
    .trimEnd();
}

/**
 * Fields for the groups that have figures. Those without go into one line: by
 * name, or as a whole group when it has none at all.
 */
function figureFields(lang: Lang, view: HealthView): APIEmbedField[] {
  const { report } = view;
  type Line = [name: string, value: string | null];
  const line = (key: RuleKey, figure: Figure): Line => [
    label(lang, key, report),
    typeof figure === "string"
      ? null
      : showNow(lang, report, { key, value: figure }),
  ];
  /** What a step can be seen to change within a week. */
  const weekLine = (key: keyof HealthReport["weekly"]): Line[] => {
    const pair = report.weekly[key];
    if (!pair) return [];
    const { now, before } = pair;
    const name = tHealth(lang, `week_${key}`);
    if (before === null) return [[name, String(now)]];
    return [[name, tHealth(lang, "with_week_before", { now, before })]];
  };
  const groups: [title: string, lines: Line[]][] = [
    [
      tHealth(lang, "activity_title"),
      [
        line("weekly_drop", report.weeklyActive),
        line("stickiness", report.stickiness),
      ],
    ],
    [
      tHealth(lang, "newcomers_title"),
      [
        line("activation", report.activation),
        line("first_reply_rate", report.firstReplyRate),
        line("first_reply_time", report.firstReplyMinutes),
        line("retention", report.retention),
      ],
    ],
    [
      tHealth(lang, "participation_title"),
      [
        line("daily_question", report.dailyParticipation),
        ...weekLine("dailyAnswers"),
        line("helping", report.thanksPerActive),
        ...weekLine("thanksGiven"),
        line("concentration", report.concentration),
        line("pulse_low", report.pulse?.average ?? "few"),
      ],
    ],
    [
      tHealth(lang, "lifecycle_title"),
      LIFECYCLE_STAGES.map((stage): Line => {
        const figure = report.lifecycle[stage];
        return [
          tHealth(lang, `stage_${stage}`),
          typeof figure === "number" ? String(figure) : null,
        ];
      }),
    ],
  ];

  const missing: string[] = [];
  const fields: APIEmbedField[] = [];
  // Without the explanations in brackets, which only matter next to a value.
  const short = (name: string) => name.replace(/ \(.*\)/, "");
  for (const [title, lines] of groups) {
    const known = lines.filter(([, value]) => value !== null);
    if (known.length === 0) {
      missing.push(short(title));
      continue;
    }
    fields.push({
      name: title,
      value: known
        .map(([name, value]) =>
          tHealth(lang, "figure", { label: name, value: value as string }),
        )
        .join("\n"),
    });
    missing.push(
      ...lines.flatMap(([name, value]) => (value === null ? short(name) : [])),
    );
  }
  const hours = hoursText(lang, view);
  if (hours) fields.push({ name: tHealth(lang, "hours_title"), value: hours });
  else missing.push(short(tHealth(lang, "hours_title")));
  if (missing.length > 0) {
    fields.push({
      name: "\u200b",
      value: tHealth(lang, "no_data", { list: missing.join(" · ") }),
    });
  }
  return fields;
}

/** Names for the places a step mentions: real channels where they are set. */
function placeNames(lang: Lang, { places, report }: HealthView) {
  const channel = (key: "welcome" | "community" | "daily") =>
    places[key] ? `<#${places[key]}>` : tHealth(lang, `place_${key}`);
  const { bestHour } = report;
  return {
    welcome: channel("welcome"),
    community: channel("community"),
    daily: channel("daily"),
    greeters: places.greeters
      ? `<@&${places.greeters}>`
      : tHealth(lang, "place_greeters"),
    time:
      bestHour === null
        ? tHealth(lang, "place_time")
        : `${clock(bestHour)}–${clock(bestHour + POSTING_WINDOW_HOURS)}`,
  };
}

/** As `done_helping` says. */
const STEP_THANKS = 3;

/** What to do, how, and how to tell that it is done. */
function stepLines(
  lang: Lang,
  view: HealthView,
  key: RuleKey,
  week: number,
): { title: string; how: string[] } {
  const places = placeNames(lang, view);
  // Two ways take turns, so the same text never appears two weeks in a row.
  const way = week % 2 === 1 ? "how" : "alt";
  const question = view.plan.step?.question;
  const text =
    key === "pulse_low" && way === "how" && isPulseDimension(question)
      ? tHealth(lang, `how_pulse_${question}`, places)
      : tHealth(lang, `${way}_${key}`, places);
  const hint = key === "daily_question" ? hourHint(lang, view) : "";
  const done = tHealth(lang, `done_${key}`, places);
  const { thanksSoFar } = view;
  const soFar =
    key === "helping" && thanksSoFar
      ? tHealth(
          lang,
          thanksSoFar < STEP_THANKS ? "thanks_so_far" : "thanks_reached",
          { count: thanksSoFar },
        )
      : "";
  return {
    title: `**${tHealth(lang, `step_${key}`)}**`,
    how: [
      tHealth(lang, "how", { text: `${text} ${hint}`.trimEnd() }),
      tHealth(lang, "done", { text: `${done} ${soFar}`.trimEnd() }),
    ],
  };
}

function stepEmbed(lang: Lang, view: HealthView): EmbedBuilder {
  const { report, plan } = view;
  const { step, later } = plan;
  if (!step) return noStepEmbed(lang, view);
  const { title, how } = stepLines(lang, view, step.key, step.week);
  const isNew = step.week === 1;
  // A step for an earlier poll is not explained by the latest one.
  const isOtherPoll =
    step.key === "pulse_low" && step.question !== report.pulse?.dimension;
  const lines = [
    ...(step.isOptional
      ? [
          [
            dropText(lang, report) ?? tHealth(lang, "no_problem"),
            tHealth(lang, "optional"),
          ].join(" "),
          "",
        ]
      : []),
    title,
    ...(isNew ? [] : [tHealth(lang, "step_continues", { week: step.week })]),
    "",
    ...(isOtherPoll
      ? []
      : [
          tHealth(lang, "why", {
            label: label(lang, step.key, report),
            value: showNow(lang, report, step),
            reason: isNew ? tHealth(lang, `reason_${step.key}`) : "",
          }).trimEnd(),
        ]),
    ...how,
  ];
  lines.push(...laterLines(lang, later));
  if (step.isOptional) lines.push(...strengthLines(lang, report));
  if (!view.hasWeeklyReport) lines.push("", tHealth(lang, "no_channel"));
  return brandEmbed(tHealth(lang, "step_title"), lines.join("\n"));
}

function laterLines(lang: Lang, later: Plan["later"]): string[] {
  if (later.length === 0) return [];
  const steps = later.map((key) => tHealth(lang, `step_${key}`)).join("; ");
  return ["", tHealth(lang, "later", { steps })];
}

const MAX_STRENGTHS = 3;

function strengthLines(lang: Lang, report: HealthReport): string[] {
  const good = strengths(report).slice(0, MAX_STRENGTHS);
  if (good.length === 0) return [];
  const list = good.map((figure) => {
    const name = label(lang, figure.key, report);
    const value = showNow(lang, report, figure);
    return `• ${tHealth(lang, "figure", { label: name, value })}`;
  });
  return ["", tHealth(lang, "fine_strengths", { list: list.join("\n") })];
}

/** What the four-week figures do not show yet; null after an ordinary week. */
function dropText(lang: Lang, report: HealthReport): string | null {
  const drops = weekDrops(report);
  if (drops.length === 0) return null;
  const list = drops.map(({ key, now, before }) =>
    tHealth(lang, "drop", {
      name: tHealth(lang, `drop_${key}`),
      now: now === "few" ? tHealth(lang, "under_five") : now,
      before,
    }),
  );
  return tHealth(lang, "weak_week", { list: list.join(", ") });
}

function noStepEmbed(lang: Lang, view: HealthView): EmbedBuilder {
  const { report } = view;
  if (view.overlooked.length > 0) {
    return brandEmbed(
      tHealth(lang, "step_title"),
      [
        tHealth(lang, "waiting_step"),
        ...laterLines(lang, view.plan.later),
        ...strengthLines(lang, report),
      ].join("\n"),
    );
  }
  if (!canJudge(report) || report.historyDays < MIN_HISTORY_DAYS) {
    // Nothing is measured, so nothing is remembered or followed up either.
    const first = view.places.daily ? "daily_question" : "stickiness";
    const { title, how } = stepLines(lang, view, first, weekNumber(dayKey()));
    const reason =
      report.historyDays < MIN_HISTORY_DAYS ? "unknown_body" : "unknown_few";
    return brandEmbed(
      tHealth(lang, "step_title"),
      [tHealth(lang, reason), "", title, ...how].join("\n"),
    );
  }
  return brandEmbed(
    tHealth(lang, weekDrops(report).length > 0 ? "step_title" : "fine_title"),
    [
      dropText(lang, report) ?? tHealth(lang, "fine_body"),
      ...strengthLines(lang, report),
    ].join("\n"),
  );
}

function followUpField(
  lang: Lang,
  report: HealthReport,
  { key, weeks, then, now, reading, compareFrom, settled }: FollowUp,
  /** It is still this week's step, not one from before. */
  isCurrent: boolean,
): APIEmbedField {
  const title =
    weeks === 0 || isCurrent
      ? "follow_title_0"
      : weeks === 1
        ? "follow_title_1"
        : "follow_title_many";
  const format = FORMATS[key];
  const vars = {
    label: label(lang, key, report),
    then: show(lang, then, format),
  };
  // Only comparable values are put side by side: two that share most of their
  // days, or answer different questions, invite a wrong conclusion.
  const values =
    reading === "early" ||
    reading === "other_question" ||
    typeof now === "string"
      ? tHealth(lang, "follow_then", vars)
      : tHealth(lang, "follow_then_now", {
          ...vars,
          now: show(lang, now, format),
        });
  const date = new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(dayKeyToDate(compareFrom));
  // Whatever is unusually low is likelier to rise again anyway.
  const isRecovery = key === "weekly_drop" && reading === "better";
  const text = isRecovery
    ? "reading_recovered"
    : (`reading_${reading}` as const);
  const lines = [`${values} ${tHealth(lang, text, { date })}`];
  if (settled) lines.push(tHealth(lang, "settled"));
  if (!isRecovery && (reading === "better" || reading === "worse")) {
    lines.push(tHealth(lang, "cause_unknown"));
  }
  const step = tHealth(lang, `step_${key}`);
  return {
    name: tHealth(lang, title, { weeks, step }),
    value: lines.join("\n"),
  };
}

function waitingFields(
  lang: Lang,
  { overlooked, uncoveredTopics }: HealthView,
): APIEmbedField[] {
  if (overlooked.length === 0) return [];
  const hidden = overlooked.length - MAX_OVERLOOKED;
  const lines = overlooked
    .slice(0, MAX_OVERLOOKED)
    .map(({ url, isNewcomer, helpersAsked }) => {
      const line = isNewcomer
        ? tHealth(lang, "waiting_newcomer", { url })
        : `• ${url}`;
      return helpersAsked
        ? `${line} · ${tHealth(lang, "waiting_asked")}`
        : line;
    });
  if (hidden > 0) lines.push(tHealth(lang, "waiting_more", { count: hidden }));
  if (uncoveredTopics.length > 0) {
    const topics = uncoveredTopics.map((topic) => topicLabel(topic, lang));
    lines.push(tHealth(lang, "uncovered", { topics: topics.join(", ") }));
  }
  return [
    {
      name: tHealth(lang, "waiting_title"),
      value: [tHealth(lang, "waiting_body"), ...lines].join("\n"),
    },
  ];
}

/** So many open questions are a problem of their own. */
const MANY_WAITING = 5;

export function healthEmbeds(
  lang: Lang,
  view: HealthView | null,
): EmbedBuilder[] {
  if (!view) {
    return [
      infoEmbed(tHealth(lang, "empty_title"), tHealth(lang, "empty_body")),
    ];
  }
  const { report, plan } = view;
  const { historyDays } = report;
  const intro = [tHealth(lang, "period")];
  if (historyDays < PERIOD_DAYS) {
    const early = historyDays < MIN_HISTORY_DAYS;
    intro.push(
      tHealth(lang, early ? "early_note" : "partial_note", {
        days: historyDays,
      }),
    );
  }
  return [
    stepEmbed(lang, view).addFields(
      ...waitingFields(lang, view),
      ...plan.followUps.map((followUp) =>
        followUpField(lang, report, followUp, followUp.key === plan.step?.key),
      ),
    ),
    infoEmbed(tHealth(lang, "figures_title"), intro.join("\n"))
      .addFields(figureFields(lang, view))
      .setFooter({ text: tHealth(lang, "footer") }),
  ];
}

/** The report with a button where the bot can help to carry out a step. */
export function healthMessage(
  lang: Lang,
  view: HealthView | null,
): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  return {
    embeds: healthEmbeds(lang, view),
    components:
      view && suggestsLiveSession(view.plan)
        ? [newSessionButton(lang, view.report.bestHour)]
        : [],
  };
}

export async function loadHealthView(guild: Guild): Promise<HealthView | null> {
  const health = await loadCommunityHealth();
  if (!health) return null;
  const [channels, greeters, dailyHour, overlooked] = await Promise.all([
    getChannelIds(),
    getGreeterRoleId(),
    getDailyHour(),
    findOverlooked(guild),
  ]);
  const isAnswerUrgent =
    overlooked.length >= MANY_WAITING ||
    overlooked.some(({ isNewcomer }) => isNewcomer);
  // Nobody can answer a question that is not posted.
  const report: HealthReport = channels.dailyQuestion
    ? health.report
    : {
        ...health.report,
        dailyParticipation: "few",
        weekly: { ...health.report.weekly, dailyAnswers: null },
      };
  const plan = planWeek(report, health.given, dayKey(), isAnswerUrgent);
  // Not while a single member could be told from the total.
  const thanked =
    plan.step?.key === "helping" && report.weekly.thanksGiven
      ? plan.given.find(({ key }) => key === "helping")
      : undefined;
  return {
    report,
    plan,
    thanksSoFar: thanked ? await thanksSince(thanked.day) : 0,
    places: {
      welcome: channels.welcome,
      community: channels.community,
      daily: channels.dailyQuestion,
      greeters,
    },
    hasWeeklyReport: channels.adminReport !== "",
    dailyHour,
    overlooked: overlooked.map(({ channelId, messageId, ...entry }) => ({
      ...entry,
      url: messageUrl(guild.id, channelId, messageId),
    })),
    uncoveredTopics: await topicsWithoutHelper(
      overlooked.flatMap(({ topics }) => topics),
    ),
  };
}

export const healthCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName("health")
    .setDescription(
      "Bu həftənin addımı və icmanın vəziyyəti / This week's step and community health (admin)",
    ),
  async execute(interaction) {
    const lang = await getLang();
    if (!interaction.inCachedGuild() || !(await isBotAdmin(interaction))) {
      await interaction.reply({
        content: tHealth(lang, "denied"),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const view = await loadHealthView(interaction.guild);
    await interaction.editReply(healthMessage(lang, view));
  },
};
