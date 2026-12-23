export type Lang = "az" | "en";

export const LANGUAGES: readonly Lang[] = ["az", "en"];

export type Vars = Record<string, string | number>;

type Dictionary<K extends string> = Record<Lang, Record<K, string>>;

/** Replaces `{name}` placeholders. Unknown placeholders are left visible. */
export function interpolate(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/**
 * Builds a typed translator for one feature. Both languages must define the
 * same keys, so a missing translation is a compile error.
 */
export function createTranslator<K extends string>(dictionary: Dictionary<K>) {
  return (lang: Lang, key: K, vars?: Vars): string =>
    interpolate(dictionary[lang][key], vars);
}
