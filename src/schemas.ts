import { z } from "zod";

export const coerceBoolean = z.preprocess((val) => {
  if (typeof val === "string") {
    if (val === "true") return true;
    if (val === "false") return false;
  }
  return val;
}, z.boolean());

export const coerceUuidArray = z.preprocess((val) => {
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}, z.array(z.string().uuid()));

/** UUID that may be explicitly cleared with null (or the string "null"). */
export const nullableUuid = z.preprocess(
  (val) => (val === "null" ? null : val),
  z.string().uuid().nullable()
);

const HAS_TIMEZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Datetime with an explicit timezone (Z or ±hh:mm), normalized to the exact
 * format the SolidTime API accepts: "YYYY-MM-DDTHH:mm:ssZ" in UTC, no milliseconds.
 */
export const utcDateTime = z.string().transform((val, ctx) => {
  const trimmed = val.trim();
  const date = new Date(trimmed);
  if (!HAS_TIMEZONE.test(trimmed) || Number.isNaN(date.getTime())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "Expected an ISO 8601 datetime with timezone, e.g. 2026-03-03T09:00:00Z or 2026-03-03T10:00:00+01:00",
    });
    return z.NEVER;
  }
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
});
