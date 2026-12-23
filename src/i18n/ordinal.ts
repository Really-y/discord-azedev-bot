const AFTER_UNIT = ["", "ci", "ci", "cü", "cü", "ci", "cı", "ci", "ci", "cu"];
const AFTER_TEN = ["", "cu", "ci", "cu", "cı", "ci", "cı", "ci", "ci", "cı"];

/**
 * The Azerbaijani ordinal ending with its hyphen: 5 → "-ci", 6 → "-cı",
 * 9 → "-cu", 100 → "-cü". It follows the last vowel of the spoken number.
 */
export function ordinalSuffix(value: number): string {
  const unit = value % 10;
  const ten = Math.floor(value / 10) % 10;
  if (unit > 0) return `-${AFTER_UNIT[unit]}`;
  if (ten > 0) return `-${AFTER_TEN[ten]}`;
  if (value === 0) return "-cı";
  // "yüz" (hundred) against "min" (thousand).
  return value % 1000 === 0 ? "-ci" : "-cü";
}
