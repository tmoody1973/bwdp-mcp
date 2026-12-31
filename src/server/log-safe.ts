/** The longest piece of a caller's own text that is repeated anywhere. */
export const MAX_CLIENT_TEXT = 64;

/** Text bound for a log line or a refusal: no new lines or terminal codes, and short (client values: the default). */
export const logSafe = (value: string, max = MAX_CLIENT_TEXT): string =>
  value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, "?").slice(0, max);
