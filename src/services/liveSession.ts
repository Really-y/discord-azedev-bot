import {
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  GuildScheduledEventStatus,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  TimestampStyles,
  time,
} from "discord.js";
import type { Guild, GuildScheduledEvent, VoiceChannel } from "discord.js";
import { getChannelIds } from "./settings.js";
import { fetchSendable } from "./setup.js";
import { SESSION_MINUTES } from "../domain/liveSession.js";
import { tLiveSession } from "../i18n/liveSession.js";
import type { Lang } from "../i18n/translate.js";
import { withLock } from "../utils/lock.js";
import { logger } from "../utils/logger.js";
import { messageUrl, plainText } from "../utils/text.js";
import { errorText } from "../utils/errorText.js";

/** By the names that Discord shows in its settings. */
const SERVER_PERMISSIONS = {
  "Create Events": PermissionFlagsBits.CreateEvents,
};
const VOICE_PERMISSIONS = {
  "View Channel": PermissionFlagsBits.ViewChannel,
  Connect: PermissionFlagsBits.Connect,
  ...SERVER_PERMISSIONS,
};

/** What the bot lacks for an event in this channel, or outside of Discord. */
export function missingPermissions(
  guild: Guild,
  channel: VoiceChannel | null,
): string[] {
  const { me } = guild.members;
  const granted = me && (channel ? channel.permissionsFor(me) : me.permissions);
  return Object.entries(channel ? VOICE_PERMISSIONS : SERVER_PERMISSIONS)
    .filter(([, flag]) => !granted?.has(flag))
    .map(([name]) => name);
}

export interface SessionPlan {
  title: string;
  start: Date;
  /** A voice channel, or a link or address. */
  place: VoiceChannel | string;
  /** For the server's audit log, where the bot is the author. */
  requestedBy: string;
}

/**
 * Discord itself is the memory: a second submission, also by another admin or
 * after a restart, finds the first event instead of creating the same one.
 */
export function createSession(
  guild: Guild,
  { title, start, place, requestedBy }: SessionPlan,
): Promise<{ event: GuildScheduledEvent; isNew: boolean }> {
  return withLock(`liveSession:${guild.id}`, async () => {
    const planned = await guild.scheduledEvents.fetch({ withUserCount: false });
    const same = planned.find(
      (event) =>
        event.name === title && event.scheduledStartTimestamp === +start,
    );
    if (same) return { event: same, isNew: false };
    const event = await guild.scheduledEvents.create({
      name: title,
      scheduledStartTime: start,
      // Discord requires an end for events outside of its channels.
      scheduledEndTime: new Date(+start + SESSION_MINUTES * 60_000),
      privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
      reason: `Live session requested by ${requestedBy}`,
      ...(typeof place === "string"
        ? {
            entityType: GuildScheduledEventEntityType.External,
            entityMetadata: { location: place },
          }
        : { entityType: GuildScheduledEventEntityType.Voice, channel: place }),
    });
    return { event, isNew: true };
  });
}

/** Name, time, place and link, for texts about the event. */
export function sessionVars(event: GuildScheduledEvent) {
  return {
    title: plainText(event.name),
    // Everyone sees it in their own timezone.
    when: event.scheduledStartAt
      ? time(event.scheduledStartAt, TimestampStyles.LongDateTime)
      : "",
    place: event.channelId
      ? `<#${event.channelId}>`
      : plainText(event.entityMetadata?.location ?? ""),
    url: event.url,
  };
}

/** Null when the event was deleted. */
async function fetchEvent(
  guild: Guild,
  eventId: string,
): Promise<GuildScheduledEvent | null> {
  try {
    // Forced: the bot does not listen to event changes, so its cache gets old.
    return await guild.scheduledEvents.fetch({
      guildScheduledEvent: eventId,
      force: true,
      withUserCount: false,
    });
  } catch (error) {
    const { code } = error as { code?: unknown };
    if (code === RESTJSONErrorCodes.UnknownGuildScheduledEvent) return null;
    throw error;
  }
}

/**
 * Links to announcements by event ID, so that a second press leads to the first
 * one. In memory: the button goes away with the first press.
 */
const announcements = new Map<string, string>();

export type AnnounceResult =
  { status: "posted"; url: string } | { status: "gone" | "failed" };

export function announceSession(
  guild: Guild,
  eventId: string,
  lang: Lang,
): Promise<AnnounceResult> {
  return withLock(`announceSession:${eventId}`, async () => {
    const earlier = announcements.get(eventId);
    if (earlier) return { status: "posted", url: earlier };
    const event = await fetchEvent(guild, eventId);
    if (event?.status !== GuildScheduledEventStatus.Scheduled) {
      return { status: "gone" };
    }
    const { community } = await getChannelIds();
    const channel = community
      ? await fetchSendable(guild.client, community)
      : null;
    if (!channel) return { status: "failed" };
    try {
      const message = await channel.send({
        content: tLiveSession(lang, "announcement", sessionVars(event)),
        allowedMentions: { parse: [] },
      });
      const url = messageUrl(guild.id, channel.id, message.id);
      announcements.set(eventId, url);
      return { status: "posted", url };
    } catch (error) {
      logger.warn("Could not announce a live session", {
        error: errorText(error),
      });
      return { status: "failed" };
    }
  });
}
