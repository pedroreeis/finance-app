export const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function normalizePasswordHash(value: string | undefined) {
  return value?.trim().replaceAll("\\$", "$");
}

export function isValidPasswordHash(value: string | undefined): value is string {
  const normalized = normalizePasswordHash(value);
  return Boolean(normalized && BCRYPT_HASH_PATTERN.test(normalized));
}

export function escapePasswordHashForDotenv(value: string) {
  return value.replaceAll("$", "\\$");
}
