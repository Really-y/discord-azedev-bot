import { db } from "./database.js";
import { lastClosedPulse } from "./pulse.js";
import type { ClosedPulse } from "./pulse.js";
import { HISTORY_DAYS, PERIOD_DAYS, buildHealth } from "../domain/health.js";
import type { HealthReport } from "../domain/health.js";
import { ACTIVITY_METRICS, isOwnAction } from "../domain/metrics.js";
import { addDays, dayKey, dayKeyToDate } from "../utils/time.js";

const FIRST_REPLY_WINDOW_DAYS = 30;
const PULSE_FRESH_DAYS = 14;
/** A first message this fresh may still get its reply, so it is not judged yet. */
const REPLY_GRACE_MS = 24 * 60 * 60 * 1000;

interface Snapshot {
  day: string;
  health: CommunityHealth;
}

/** Rows where the member did something, not only received thanks. */
const OWN_ACTION = {
  OR: ACTIVITY_METRICS.filter((metric) => isOwnAction({ [metric]: 1 })).map(
    (metric) => ({ [metric]: { gt: 0 } }),
  ),
};

export interface CommunityHealth {
  report: HealthReport;
  pulse: ClosedPulse | null;
}

const SNAPSHOT_KEY = "HEALTH_SNAPSHOT";

/**
 * The report for today, worked out once a day. Every figure ends yesterday, so
 * a second calculation could only differ by who has left since, and comparing
 * the two would tell an admin which group that person was in.
 */
export async function loadCommunityHealth(): Promise<CommunityHealth | null> {
  const day = dayKey();
  const saved = await db.setting.findUnique({ where: { key: SNAPSHOT_KEY } });
  if (saved) {
    const snapshot = JSON.parse(saved.value) as Snapshot;
    if (snapshot.day === day) return snapshot.health;
  }
  const health = await computeCommunityHealth();
  if (!health) return null;
  const value = JSON.stringify({ day, health } satisfies Snapshot);
  await db.setting.upsert({
    where: { key: SNAPSHOT_KEY },
    update: { value },
    create: { key: SNAPSHOT_KEY, value },
  });
  return health;
}

/** Null until there is at least one complete day of activity. */
export async function computeCommunityHealth(): Promise<CommunityHealth | null> {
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
      where: { day: { gte: addDays(today, -HISTORY_DAYS), lt: today }, ...OWN_ACTION },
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

  const report = buildHealth({
    today,
    dataStart,
    members: members.map((member) => ({
      id: member.id,
      joinedDay: member.joinedAt && dayKey(member.joinedAt),
      lastActiveDay: member.lastActive && dayKey(member.lastActive),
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
    pulseAverage: pulse?.result?.average ?? "few",
  });
  return { report, pulse };
}
