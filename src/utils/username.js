export function normalizeUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}

export function isValidUsername(value) {
  return /^[a-z0-9._]{3,30}$/.test(normalizeUsername(value));
}
