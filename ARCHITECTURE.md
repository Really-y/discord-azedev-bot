# Azedev OS: architecture

How the bot is built, the rules it follows, and why. Setup and commands are in
[README.md](README.md) (Azerbaijani).

## 1. Purpose and principles

Communities go quiet when newcomers get no reply, a few people carry every
conversation, and nobody notices either. The bot works on those three things.

1. **People over points.** Points are feedback, not the goal. The moments that
   matter are a newcomer's first reply, a thank-you with a reason, and two
   people who meet. Points for sheer volume are capped.
2. **Opt-in for anything personal.** Contacting or analysing a member needs
   their consent, and so does naming them next to a stranger (Coffee Roulette).
   This is also what Discord's Developer Policy asks for.
3. **Never punish absence.** Streaks count weeks and forgive one, a restart is
   a welcome and not a loss, and reminders stop after two.
4. **Admins see the community, not individuals.** Groups under five people are
   hidden.
5. **Fail gracefully.** Every AI call has a built-in fallback, every scheduled
   post can be retried, and one failed startup step does not stop the rest.

**Language and tone.** Everything members see exists in Azerbaijani (default)
and English (`/ayar language`). The tone is direct and concrete: no motivational
clichés and no guilt. Code, comments and commits are in English.

### Evidence behind the main choices

| Choice | Based on |
|---|---|
| Alert greeters when a newcomer's first message has no reply for 20 minutes, and once more the next day unless members who know the topic were called: at most two posts by the bot under one message | In six newsgroups, newcomers whose first post got a reply came back more often ([Joyce & Kraut 2006](https://doi.org/10.1111/j.1083-6101.2006.00033.x)). A correlation, not an experiment |
| Streaks count weeks, not days, and forgive a missed one; losses are never announced | Highlighting a broken streak lowers engagement, less so when it can be repaired ([Silverman & Barasch 2023](https://doi.org/10.1093/jcr/ucac029)). Weeks are a design judgement: a daily streak resets everyone who is here on working days only |
| `/quests` links to messages nobody has answered, and the bot tells members about the first reply to what it posted for them | The same finding about replies: a reply only helps if it is written, and seen |
| An unanswered question goes to two members who chose its topic, not to a role or everyone | The bystander effect: people help less when many others could ([Fischer et al. 2011](https://doi.org/10.1037/a0023304), a review of studies on emergencies). That it carries over to questions is our assumption |
| "Closest achievements" and small daily targets | Effort rises near a goal ([Kivetz, Urminsky & Zheng 2006](https://business.columbia.edu/faculty/research/goal-gradient-hypothesis-resurrected-purchase-acceleration-illusionary-goal)); shown for loyalty programmes |
| Quests adapt to a chosen way of taking part, can be swapped, and are never required | Self-Determination Theory: autonomy, competence, relatedness. A framework, not a tested effect of quests |
| Shared weekly goal slightly below a normal week, with one equal reward | A design judgement: ranking discourages those at the bottom, and so does a goal that fails every week |
| `/quiz` names a way of taking part only when it comes up in four of six answers | Our calculation: at three, 65% of random answers would get a name, at four 15%. Everyone else may choose one themselves |
| `/insights` shows earlier counts but draws no conclusion from them, and the AI does not see them | Our simulation: for members whose habits do not change, counts of two periods still often differ by half |
| After a sudden drop, "up again" is not called a success of the step | Regression to the mean ([Barnett et al. 2005](https://pubmed.ncbi.nlm.nih.gov/15333621/)): what is unusually low is usually higher the next time anyway |
| Few active writers and silent newcomers raise an alarm only when extreme | In four health forums 1% of the users wrote about three quarters of the content ([van Mierlo 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC3939180/)), and many people join only to read ([Preece et al. 2004](https://www.cis.uoguelph.ca/~nonnecke/research/CHB_Proof.pdf)). The exact limits are judgement |
| Few public celebrations: new roles and help given | A design judgement: in a small server, announcing every step makes the bot the loudest member |

These studies were done elsewhere. Whether they hold here is what `/health` and
the weekly pulse are for. The thresholds in `src/domain/health.ts` are
judgement calls and should be revisited after a month or two of real data.

## 2. Stack

Node.js ≥ 20.12, TypeScript (strict, NodeNext modules), discord.js 14, Prisma 5
with SQLite, node-cron, Gemini with Groq as the fallback, vitest.

One process serves one community. Settings, points and statistics are not split
by server, so every other server is ignored (`services/homeGuild.ts`): its
administrators would otherwise be admins here. SQLite is enough for that, and it
makes in-memory locks safe. Running two instances against one database is
**not** supported.

## 3. Layers

```
src/
├── index.ts, env.ts   process start, intents, shutdown
├── events/            gateway events → services
├── commands/          slash commands and the !thanks prefix command
├── components/        buttons and modals, by custom ID
├── cron/              when something runs
├── services/          reads and writes data, talks to Discord and AI
├── domain/            rules as pure functions: no database, no Discord, no clock
├── i18n/              texts per feature, az and en side by side
└── utils/             time, locks, embeds, constants, logging
```

- `domain` imports nothing from the other layers except `utils` helpers and
  constants. New rules go there first, with tests.
- Texts live only in `i18n`. `createTranslator({ az, en })` makes a missing key
  a compile error. Command descriptions are bilingual because Discord registers
  them once.
- Relative imports end in `.js`, which Node needs in ES modules.
- Embeds are built with `utils/embedBuilder.ts`.

### Components

Custom IDs are `prefix:action:arg…`; `components/index.ts` finds the handler by
prefix. There are no collectors, so buttons keep working after a restart. An ID
can be sent by anyone who sees the message: a handler must check who pressed it
and must not trust its arguments.

Text from members goes through `utils/text.ts` before the bot posts it. The
client notifies nobody by default: a message that should do so names the people
or the role in its `allowedMentions`. A role is handed out only after `roleProblem`
finds no staff permissions, neither server-wide nor in a channel.

## 4. How activity becomes progress

Everything a member does goes through `track()` in `services/progress.ts`:

```
event → messageActivity / kudos / components → track(metrics, xp, points)
          1. DailyActivity counters
          2. streak (first own action of the week)
          3. quests
          4. XP and level
          5. achievements (some depend on the level)
      → ProgressEvent[] → celebrations.ts (private reply or channel post, roles)
```

- `track()` holds a lock per member (`withMemberLock`, **not re-entrant**).
  Never call it from code that already holds that member's lock.
- Do not use interactive Prisma transactions. With SQLite they deadlock under
  parallel writes; use the member lock with `db.$transaction([...])`.
- Message and voice XP together stop at `DAILY_PASSIVE_XP_CAP` per day.
- Being thanked is not the member's own action: it earns points but does not
  keep a streak alive.
- `domain/messageQuality.ts` ignores empty noise ("aaaa", links, lone emoji)
  and `messageActivity.ts` ignores repeats and very fast messages.

## 5. Schedule

Times are in `TIMEZONE` (Asia/Baku). Use `scheduleJob`, which logs failures and
skips overlapping runs.

| Job | Runs | How it avoids duplicates and catches up |
|---|---|---|
| `dailyQuestion` | hourly 8–21, from `/ayar daily-hour` (default 10) | One row per day, written after sending. Skips a day when nobody answered yesterday's. After a poll result the question continues its topic (`pulseQuestion`) |
| `communityGoal` | every hour at :30 | One row per ISO week |
| `pulse` | hourly | One row per ISO week; opens Tue 12:00, closes Thu 12:00 |
| `coffeeRoulette` | Fri hourly 12–20 | `onceAWeek`; `CoffeePair.threadId` records how far each pair got. With nobody to pair, one invitation in four weeks |
| `coffeeLate` | Sat hourly 12–20 | `onceAWeek`; pairs those who joined after Friday's draw or were left over |
| `coffeeNudge` | Sun hourly 18–21 | `onceAWeek` |
| `weeklyRecap` | Sun hourly 20–23 | `onceAWeek` |
| `healthReport` | Mon hourly 9–20 | `onceAWeek`; then stores the step it gave in `Setting` (`HEALTH_STEPS`) |
| `newcomerAlerts` | every 5 min, 09–23 | `NewcomerWatch.alertedAt`, `remindedAt` |
| `helpers` | every 10 min, 09–22 (weekends from 11) | `WaitingMessage.askedAt`; introductions first, each helper once in 24 hours, once a week after four calls without a reply to anyone |
| `inactivityReminder` | daily 18:00 | `lastReminderAt`, at most two per absence: first a question, then a discussion to read |
| `voiceActivity` | every 5 min | Needs at least two people who can hear each other |
| `housekeeping` | daily 04:20, and at startup when it has not run that day | `LAST_RUN:housekeeping`; `VACUUM` stops all writes for a few seconds |

Before logging in, the bot checks that every table exists and can be written, and
exits otherwise. It keeps trying while Discord is unreachable. On SIGTERM it
starts nothing new and waits up to 10 seconds for running jobs and events
(`utils/inFlight.ts`): a post cut off before it was noted would be sent twice.
When Discord closes the connection for good (token reset, intent turned off), it
exits with an error, so that pm2 shows it.

What happens when something fails while the bot runs:

- **Discord unreachable.** A greeter alert, call for help or reminder is claimed
  before it is sent, and released again when sending fails with a network error
  or a 5xx (`utils/outage.ts`). Any other error counts as sent: it would fail
  again, or, when only Discord's answer was lost, ping people twice. No voice time is counted without a gateway connection.
- **Bot offline.** Before it calls for help or keeps yesterday's question open, it
  looks in the channel for answers it missed. A poll counts as closed at its
  scheduled end, so an old result is not announced. Last week's goal is settled
  until Thursday.
- **Database read-only or full.** `checkWritable` runs before posts that are noted
  only afterwards; otherwise they would be repeated every hour.
- **Killed between confirming a coffee meeting and paying for it.** The next press
  of the button pays: the ledger shows who has the reward.
- **Bot moved to another server.** Channels of the old one are ignored, and
  `/ayar setup` creates new ones.

At startup the bot registers commands, creates missing core channels and roles,
updates who has left, and posts today's question and goal if they are missing.
Missing level roles come last: they take one request each.
Discord gives out the member list once per 30 seconds, so after a quick restart it
is asked for again in the background. `guildAvailable` repeats setup, member list
and level roles after an outage.

Since November 2026 bots get no name and no role settings of channels they cannot
see. While there are any, the bot takes no role for a harmless label by itself
(`isPlainRole` in `services/setup.ts`), because it may open one of them.

A load test with 10,000 invented members and 18 months of history found SQLite
and one process to be enough. The slowest read is the all-time board, so
everyone shares one result for a minute (`services/leaderboard.ts`). Near 30,000
members, an index on `Transaction(type, userId, description, amount)` helps next.

## 6. Data

The schema with comments is in `prisma/schema.prisma`. What to know:

- `DailyActivity` holds numbers per member and day. Quests, achievements, goals,
  insights and health are all derived from it.
- Days are stored as `"YYYY-MM-DD"` in the community timezone. Use
  `utils/time.ts`; never use the host's local time.
- `Transaction` is the points ledger. `awardPoints` and `deductPoints` keep it
  and the balance together.
- `UserQuest` rows are deleted after 90 days: only the last two days are used, and
  they would make up half of the file. `DailyActivity` keeps the counts.
- `Setting` overrides `.env`. The value `off` means that an admin turned the
  channel off on purpose, so setup does not create it again.

### The admin report

`/health` and the Monday report open with one step for the week. Only the Monday
report remembers it, after posting. `planWeek` in `domain/health.ts` holds the
rules: a step stays up to four weeks while it applies, a sudden drop interrupts
it, and "then and now" waits until the two values share almost no days (a week
for weekly active members, six for the poll, four for the rest). It never says
that the step caused the change. When nothing needs attention, `improvable` gives
the figure with the most room, so that every Monday has something to do. Links to
messages that have waited for a day come with every report.

When the step is a live session (`LIVE_STEPS`), the report has a button that
creates a Discord event (`services/liveSession.ts`). The bot never does so by
itself and stores nothing about it: a repeated submission is recognised by the
name and time of the events that Discord already has.

Thresholds are set for 10 to 40 weekly active members: habits are averaged over
four weeks, and a drop needs at least five people and 30% below the usual week.

### Privacy rules

These are promises made to members in `/mydata`, `/preferences` and `/insights`.
Changing one means changing those texts too.

| Rule | Where |
|---|---|
| No message text in the database, logs or AI prompts | `messageActivity.ts`, `ai.ts` |
| No names or IDs in AI prompts | `ai.ts` |
| Who talked to whom stays in memory for the day and is never stored | `messageActivity.ts` |
| Nothing is recorded about members with `trackingOptOut`, and nothing public says that they opted out | every service |
| Individual analysis: own data, after consent, ephemeral | `insights.ts`, `quiz.ts` |
| Groups under five are hidden from admins, also when only one side of a share is that small, and the report is worked out once a day, so that asking again right after someone joins or leaves shows nothing. Poll averages are given in words below ten votes | `domain/health.ts`, `services/health.ts` |
| Who thanked whom is recognisable until the following night only | `housekeeping.ts` |
| An unanswered message is kept as a link with its author, never as text, until it is answered or a week has passed. Links from public channels only appear in the admin report and the Sunday recap. The recap leaves out introductions and whatever someone may have answered without “reply”. Private threads, such as those of coffee pairs, are never listed and never bring in greeters or helpers. Its topic is a keyword match made when it arrives (`domain/helpTopics.ts`) | `waitingMessages.ts` |
| Which of its own posts stand for whom (introductions, daily answers, calls for help, alerts and reply notices): 30 days. Which message a call is about: until it is answered or a week has passed | `memberPosts.ts` |
| Whoever left the server is forgotten after 180 days: they can no longer use `/mydata` | `memberData.ts` |
| Deleted rows are also erased from the database file | `housekeeping.ts` |
| Pulse votes are keyed with a secret that is erased on closing | `pulse.ts` |
| Direct messages only with `dmOptIn` | `reengagement.ts` |
| Paired with another member only with `coffeeOptIn` | `roulette.ts` |
| Deletion leaves only the ID and the opt-out mark | `memberData.ts` |

A new table with member data must cascade on user deletion and be added to
`exportMemberData`.

## 7. AI

`generateText()` tries Gemini twice, then Groq, and returns `null` when none
works. AI writes the daily question and, only when a member asks, a short comment
on the activity counts of their own insights. Both keys are optional. Providers
retire models often: `GEMINI_MODEL` and `GROQ_MODEL` replace them without a code
change.

## 8. Tests

| Command | What it covers |
|---|---|
| `npm test` | Rules, services and handlers against a real SQLite file and Discord fakes; also the upgrade from the first version |
| `npm run test:e2e` | The built bot as its own process against a local mock of Discord's REST API and gateway: a member's life, and a week of scheduled jobs |

The mock (`tests/e2e/mockDiscord.ts`) rejects what Discord rejects: messages over
the limits, invalid commands, double answers and answers after three seconds. It
also enforces the permissions of the invite link in the README, hides channels
the bot cannot see, and gives out the member list once in 30 seconds. A test that needs a scheduled job calls
`harness.run(at, file, fn)`, which moves the bot's clock.

## 9. Changing things

- **New command:** file in `commands/`, add it to `commands/index.ts`, texts in
  `i18n/`, a line in `/help`.
- **New quest or achievement:** one line in `domain/`, its texts in `i18n/`. A
  quest that is not always possible also needs a rule in `questFit`.
- **Schema:** edit `schema.prisma`, run `npm run db:migrate`, and check the
  migration against a copy of real data. `tests/upgrade.test.ts` shows how.
- **Before committing:** `npm run lint && npm test && npm run test:e2e`.

## 10. Operations

- `npm run build && npm start` under a process manager that restarts it.
- Back up the SQLite file before every `prisma migrate deploy`.
- The bot's role must be above the roles it gives. `/ayar setup` reports
  anything it could not do.
- Known limits: once-a-day limits that depend on who talked to whom reset on a
  restart, and AutoMod does not see text entered in the bot's forms.
