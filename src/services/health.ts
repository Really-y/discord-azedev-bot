import { db, readNote, writeNote, VISIBLE_MEMBER } from "./database.js";
import { memberSince } from "../domain/newcomers.js";
import { lastClosedPulse } from "./pulse.js";
import { HISTORY_DAYS, PERIOD_DAYS, buildHealth } from "../domain/health.js";
import type { GivenStep, HealthReport } from "../domain/health.js";
import { ACTIVITY_METRICS, isOwnAction } from "../domain/metrics.js";
import { addDays, dayKey, dayKeyToDate } from "../utils/time.js";

const FIRST_REPLY_WINDOW_DAYS = 30;
const PULSE_FRESH_DAYS = 14;
/** A first message this fresh may still get its reply, so it is not judged yet. */
const REPLY_GRACE_MS = 24 * 60 * 60 * 1000;

/** Raised when the report changes shape, so an older snapshot is not read. */
const SNAPSHOT_VERSION = 4;

interface Snapshot {
  version: number;
  day: string;
  report: HealthReport;
}

/** Rows where the member did something, not only received thanks. */
const OWN_ACTION = {
  OR: ACTIVITY_METRICS.filter((metric) => isOwnAction({ [metric]: 1 })).map(
    (metric) => ({ [metric]: { gt: 0 } }),
  ),
};

export interface CommunityHealth {
  report: HealthReport;
  /** Steps from earlier weekly reports, the latest last. */
  given: GivenStep[];
}

const SNAPSHOT_KEY = "HEALTH_SNAPSHOT";
const STEPS_KEY = "HEALTH_STEPS";

async function readJson<T>(key: string): Promise<T | null> {
  const note = await readNote(key);
  return note === null ? null : (JSON.parse(note) as T);
}

const writeJson = (key: string, content: unknown) =>
  writeNote(key, JSON.stringify(content));

/** Thanks said from this day on, today included. */
export async function thanksSince(day: string): Promise<number> {
  const { _sum } = await db.dailyActivity.aggregate({
    where: { day: { gte: day }, user: VISIBLE_MEMBER },
    _sum: { thanksGiven: true },
  });
  return _sum.thanksGiven ?? 0;
}

export async function loadCommunityHealth(): Promise<CommunityHealth | null> {
  const report = await reportOfTheDay();
  if (!report) return null;
  return { report, given: (await readJson<GivenStep[]>(STEPS_KEY)) ?? [] };
}

/**
 * Only the weekly report calls this, after it was posted: "last week's step"
 * is what every admin saw, not what someone found with /health in between.
 * The figures are stored as published: a small group is only a limit here too.
 */
export async function rememberSteps(given: GivenStep[]): Promise<void> {
  await writeJson(STEPS_KEY, given);
}

/**
 * The report for today, worked out once a day. Every figure ends yesterday, so
 * a second calculation could only differ by who has left since, and comparing
 * the two would tell an admin which group that person was in.
 */
async function reportOfTheDay(): Promise<HealthReport | null> {
  const day = dayKey();
  const saved = await readJson<Snapshot>(SNAPSHOT_KEY);
  if (saved?.version === SNAPSHOT_VERSION && saved.day === day) {
    return saved.report;
  }
  const report = await computeHealthReport();
  if (!report) return null;
  const snapshot: Snapshot = { version: SNAPSHOT_VERSION, day, report };
  await writeJson(SNAPSHOT_KEY, snapshot);
  return report;
}

/** Null until there is at least one complete day of activity. */
async function computeHealthReport(): Promise<HealthReport | null> {
  const today = dayKey();
  const first = await db.dailyActivity.aggregate({ _min: { day: true } });
  const dataStart = first._min.day;
  if (!dataStart || dataStart >= today) return null;

  const [members, activity, watches, hours, pulse] = await Promise.all([
    db.user.findMany({
      where: { trackingOptOut: false },
      select: {
        id: true,
        leftAt: true,
        joinedAt: true,
        firstMessageAt: true,
        lastActive: true,
      },
    }),
    db.dailyActivity.findMany({
      where: {
        day: { gte: addDays(today, -HISTORY_DAYS), lt: today },
        ...OWN_ACTION,
      },
      select: {
        userId: true,
        day: true,
        messages: true,
        thanksGiven: true,
        dailyAnswers: true,
      },
    }),
    db.newcomerWatch.findMany({
      where: {
        createdAt: {
          gte: dayKeyToDate(addDays(today, -FIRST_REPLY_WINDOW_DAYS)),
          lte: new Date(Date.now() - REPLY_GRACE_MS),
        },
        user: { trackingOptOut: false },
      },
      select: { createdAt: true, repliedAt: true },
    }),
    db.hourlyActivity.groupBy({
      by: ["hour"],
      where: { day: { gte: addDays(today, -PERIOD_DAYS), lt: today } },
      _sum: { messages: true },
    }),
    lastClosedPulse(dayKeyToDate(addDays(today, -PULSE_FRESH_DAYS))),
  ]);

  const dayOf = (date: Date | null) => date && dayKey(date);
  return buildHealth({
    today,
    dataStart,
    members: members.map((member) => ({
      id: member.id,
      joinedDay: dayOf(memberSince(member)),
      lastActiveDay: dayOf(member.lastActive),
      hasWritten: member.firstMessageAt !== null,
      hasLeft: member.leftAt !== null,
    })),
    activity,
    firstReplies: watches.map(({ createdAt, repliedAt }) =>
      repliedAt
        ? Math.max(0, repliedAt.getTime() - createdAt.getTime()) / 60_000
        : null,
    ),
    hours: hours.map(({ hour, _sum }) => ({
      hour,
      messages: _sum.messages ?? 0,
    })),
    pulse: pulse?.result
      ? {
          dimension: pulse.dimension,
          average: pulse.result.average,
          votes: pulse.result.votes,
        }
      : null,
  });
}
