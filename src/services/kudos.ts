import { db } from "./database.js";
import { isOptedOut, track } from "./progress.js";
import type { ProgressEvent } from "./progress.js";
import {
  checkLimits,
  checkRecipient,
  thanksFingerprint,
} from "../domain/kudos.js";
import type { ThanksRefusal } from "../domain/kudos.js";
import { THANKS_POINTS, XP_VALUES } from "../utils/constants.js";
import { withLock } from "../utils/lock.js";
import { dayKey } from "../utils/time.js";

export interface ThanksInput {
  giver: { id: string; username: string };
  receiver: { id: string; username: string; bot: boolean; isMember: boolean };
}

export type ThanksResult =
  | { status: "refused"; reason: ThanksRefusal }
  | {
      status: "ok";
      /** False when the receiver asked the bot not to record anything. */
      rewarded: boolean;
      giverEvents: ProgressEvent[];
      receiverEvents: ProgressEvent[];
    };

/**
 * Fingerprints per giver for today. The database already covers recorded
 * members across restarts; this covers those who opted out, for whom nothing
 * may be stored.
 */
const givenToday = new Map<string, Set<string>>();
let currentDay = "";

function memoryFor(giverId: string, day: string): Set<string> {
  if (day !== currentDay) {
    givenToday.clear();
    currentDay = day;
  }
  const entry = givenToday.get(giverId) ?? new Set<string>();
  givenToday.set(giverId, entry);
  return entry;
}

/** Checks the limits and rewards both sides. */
export async function giveThanks(input: ThanksInput): Promise<ThanksResult> {
  const { giver, receiver } = input;
  const invalid = checkRecipient(giver.id, receiver);
  if (invalid) return { status: "refused", reason: invalid };

  // One at a time per giver, so parallel commands cannot pass the same check.
  return withLock(`kudos:${giver.id}`, async () => {
    const day = dayKey();
    const fingerprint = thanksFingerprint(
      process.env.DISCORD_TOKEN ?? "",
      day,
      giver.id,
      receiver.id,
    );
    const description = `Thanks received #${fingerprint}`;
    const memory = memoryFor(giver.id, day);
    const [activity, previous] = await Promise.all([
      db.dailyActivity.findFirst({
        where: { day, user: { discordId: giver.id } },
        select: { thanksGiven: true },
      }),
      db.transaction.findFirst({
        where: { user: { discordId: receiver.id }, description },
        select: { id: true },
      }),
    ]);
    const refusal = checkLimits({
      givenToday: Math.max(activity?.thanksGiven ?? 0, memory.size),
      alreadyThanked: previous !== null || memory.has(fingerprint),
    });
    if (refusal) return { status: "refused", reason: refusal };

    // The slot is used up before anyone is paid: a crash in between can cost
    // the receiver a reward but never hands out an extra one.
    memory.add(fingerprint);
    const giverEvents = await track({
      discordId: giver.id,
      username: giver.username,
      metrics: { thanksGiven: 1 },
      xp: XP_VALUES.thanksGiven,
    });
    const rewarded = !(await isOptedOut(receiver.id));
    const receiverEvents = await track({
      discordId: receiver.id,
      username: receiver.username,
      metrics: { thanksReceived: 1 },
      xp: XP_VALUES.thanksReceived,
      points: { amount: THANKS_POINTS, reason: description },
    });
    return { status: "ok", rewarded, giverEvents, receiverEvents };
  });
}
