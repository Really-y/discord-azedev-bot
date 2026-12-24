export interface CoffeeMember {
  id: string;
  isNewcomer: boolean;
  /** Was available for an earlier round but got no pair in it. */
  waiting: boolean;
}

export interface PastPair {
  a: string;
  b: string;
  weeksAgo: number;
}

export interface CoffeeMatching {
  pairs: [string, string][];
  /** The member left over when the count is odd. */
  sittingOut: string | null;
}

/**
 * Meeting someone new matters most, then meeting someone not seen for long, then
 * mixing newcomers with regulars. The gaps between the numbers keep that order.
 */
const REPEAT_COST = 1000;
const RECENCY_COST = 100;
const SAME_GROUP_COST = 1;

/** Up to this size every possible matching is compared (945 for 10 members). */
const EXACT_LIMIT = 10;
/** Improvement passes for larger groups. It normally settles in two or three. */
const MAX_PASSES = 10;

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Picks who sits out: never someone who is already waiting if that can be
 * avoided, then whoever was paired most recently, then most often.
 * `members` must be shuffled, because ties go to the first one.
 */
function chooseSittingOut(
  members: readonly CoffeeMember[],
  past: readonly PastPair[],
): CoffeeMember {
  const history = new Map<string, { weeksAgo: number; count: number }>();
  for (const { a, b, weeksAgo } of past) {
    for (const id of [a, b]) {
      const entry = history.get(id) ?? { weeksAgo: Infinity, count: 0 };
      history.set(id, {
        weeksAgo: Math.min(entry.weeksAgo, weeksAgo),
        count: entry.count + 1,
      });
    }
  }
  const settled = members.filter((member) => !member.waiting);
  const candidates = settled.length > 0 ? settled : members;
  const of = (member: CoffeeMember) =>
    history.get(member.id) ?? { weeksAgo: Infinity, count: 0 };
  return candidates.reduce((best, member) => {
    const x = of(member);
    const y = of(best);
    if (x.weeksAgo !== y.weeksAgo)
      return x.weeksAgo < y.weeksAgo ? member : best;
    return x.count > y.count ? member : best;
  });
}

type Pair = [CoffeeMember, CoffeeMember];
type Cost = (a: CoffeeMember, b: CoffeeMember) => number;

function costFunction(past: readonly PastPair[]): Cost {
  const lastMet = new Map<string, number>();
  for (const { a, b, weeksAgo } of past) {
    const key = pairKey(a, b);
    lastMet.set(key, Math.min(lastMet.get(key) ?? Infinity, weeksAgo));
  }
  return (a, b) => {
    const weeksAgo = lastMet.get(pairKey(a.id, b.id));
    const repeat =
      weeksAgo === undefined
        ? 0
        : REPEAT_COST + RECENCY_COST / Math.max(1, weeksAgo);
    return repeat + (a.isNewcomer === b.isNewcomer ? SAME_GROUP_COST : 0);
  };
}

function matchExactly(members: readonly CoffeeMember[], cost: Cost): Pair[] {
  let best: Pair[] = [];
  let bestCost = Infinity;
  const visit = (rest: readonly CoffeeMember[], pairs: Pair[], sum: number) => {
    if (sum >= bestCost) return;
    if (rest.length === 0) {
      best = pairs;
      bestCost = sum;
      return;
    }
    const [first, ...others] = rest;
    for (const partner of others) {
      visit(
        others.filter((member) => member !== partner),
        [...pairs, [first, partner]],
        sum + cost(first, partner),
      );
    }
  };
  visit(members, [], 0);
  return best;
}

/** Pairs neighbours, then swaps partners between two pairs while that helps. */
function matchApproximately(
  members: readonly CoffeeMember[],
  cost: Cost,
): Pair[] {
  const pairs: Pair[] = [];
  for (let i = 0; i < members.length; i += 2) {
    pairs.push([members[i], members[i + 1]]);
  }
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let improved = false;
    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        const [a, b] = pairs[i];
        const [c, d] = pairs[j];
        const now = cost(a, b) + cost(c, d);
        if (now === 0) continue;
        const straight = cost(a, c) + cost(b, d);
        const crossed = cost(a, d) + cost(b, c);
        if (Math.min(straight, crossed) >= now) continue;
        [pairs[i], pairs[j]] =
          straight <= crossed
            ? [
                [a, c],
                [b, d],
              ]
            : [
                [a, d],
                [b, c],
              ];
        improved = true;
      }
    }
    if (!improved) break;
  }
  return pairs;
}

/** Pairs everyone up, avoiding people who have already met. */
export function matchMembers(
  members: readonly CoffeeMember[],
  past: readonly PastPair[],
  random: () => number = Math.random,
): CoffeeMatching {
  let pool = shuffle(members, random);
  if (pool.length < 2) return { pairs: [], sittingOut: pool[0]?.id ?? null };

  let sittingOut: CoffeeMember | null = null;
  if (pool.length % 2 === 1) {
    const chosen = chooseSittingOut(pool, past);
    sittingOut = chosen;
    pool = pool.filter((member) => member !== chosen);
  }

  const cost = costFunction(past);
  const pairs =
    pool.length <= EXACT_LIMIT
      ? matchExactly(pool, cost)
      : matchApproximately(pool, cost);
  return {
    pairs: pairs.map(([a, b]) => [a.id, b.id]),
    sittingOut: sittingOut?.id ?? null,
  };
}

/**
 * Two or three members run out of new faces at once. They are matched as usual,
 * but only into a pair that has not met for `minWeeks`; if there is none, nobody
 * is paired.
 */
export function matchFew(
  members: readonly CoffeeMember[],
  past: readonly PastPair[],
  minWeeks: number,
  random: () => number = Math.random,
): CoffeeMatching {
  const recent = new Set(
    past
      .filter(({ weeksAgo }) => weeksAgo < minWeeks)
      .map(({ a, b }) => pairKey(a, b)),
  );
  const mayMeet = ([a, b]: readonly CoffeeMember[]) =>
    !recent.has(pairKey(a.id, b.id));
  const without = (out: CoffeeMember) =>
    members.filter((member) => member !== out);

  if (members.length === 2 && mayMeet(members)) {
    return matchMembers(members, past, random);
  }
  const candidates =
    members.length === 3 ? members.filter((out) => mayMeet(without(out))) : [];
  if (candidates.length === 0) return { pairs: [], sittingOut: null };
  const out = chooseSittingOut(shuffle(candidates, random), past);
  return { ...matchMembers(without(out), past, random), sittingOut: out.id };
}

/**
 * One question per level, so a conversation starts easy and gets more personal.
 * They take turns by week, so nobody meets the same one again for as many weeks
 * as there are questions.
 */
export function pickIcebreakers(
  levels: readonly (readonly string[])[],
  week: number,
): string[] {
  return levels.map((level) => level[week % level.length]);
}
