import { checkWritable, db } from "../services/database.js";
import { dayKey, isoWeek } from "../utils/time.js";

/**
 * Runs a weekly job at most once per week, across restarts. The job can then be
 * scheduled for several hours of its day, so a short outage does not cost the
 * whole week. `run` returns false when it could not do its work and should be
 * tried again at the next tick.
 */
export async function onceAWeek(
  job: string,
  run: () => Promise<boolean>,
): Promise<void> {
  const key = `LAST_RUN:${job}`;
  const value = isoWeek(dayKey());
  const last = await db.setting.findUnique({ where: { key } });
  if (last?.value === value) return;
  await checkWritable();
  if (!(await run())) return;
  await db.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}
