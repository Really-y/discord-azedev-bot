import { Status } from "discord.js";
import type { Client, Guild } from "discord.js";
import { isHomeGuild } from "../services/homeGuild.js";
import { scheduleJob } from "./schedule.js";
import { applyLevelRoles } from "../services/celebrations.js";
import { track } from "../services/progress.js";
import { VOICE_TICK_MINUTES, XP_VALUES } from "../utils/constants.js";

/**
 * Members in a real conversation: at least two people in the channel who can
 * hear each other. Idling alone, muted, deafened, or in the AFK channel earns nothing.
 */
export function talkingMembers(
  guild: Guild,
): { id: string; username: string }[] {
  return [...guild.channels.cache.values()].flatMap((channel) => {
    if (!channel.isVoiceBased() || channel.id === guild.afkChannelId) return [];
    const present = [...channel.members.values()].filter(
      (member) => !member.user.bot && !member.voice.deaf,
    );
    // Silent listeners count, but someone has to be able to speak.
    if (present.length < 2 || present.every((member) => member.voice.mute)) {
      return [];
    }
    return present.map((member) => ({
      id: member.id,
      username: member.user.username,
    }));
  });
}

export async function runVoiceTick(client: Client): Promise<void> {
  // Without a connection nobody is seen leaving, and time would run on.
  if (client.ws.shards.some(({ status }) => status !== Status.Ready)) return;
  for (const guild of client.guilds.cache.values()) {
    if (!isHomeGuild(guild.id)) continue;
    for (const member of talkingMembers(guild)) {
      const events = await track({
        discordId: member.id,
        username: member.username,
        metrics: { voiceMinutes: VOICE_TICK_MINUTES },
        passiveXp: XP_VALUES.voiceTick,
      });
      await applyLevelRoles(guild, member.id, events);
    }
  }
}

export function startVoiceActivity(client: Client): void {
  scheduleJob("voiceActivity", `*/${VOICE_TICK_MINUTES} * * * *`, () =>
    runVoiceTick(client),
  );
}
