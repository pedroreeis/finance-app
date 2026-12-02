import { describe, expect, it } from "vitest";
import {
  escapePasswordHashForDotenv,
  isValidPasswordHash,
  normalizePasswordHash
} from "@/lib/password";

describe("configuração de senha", () => {
  const hash = "$2b$12$H7msJJ6IVkQjJbaX0LByTuR8PTJpOZW33noXy64R.10iHpM3WYz5u";

  it("reconhece um hash bcrypt completo", () => {
    expect(isValidPasswordHash(hash)).toBe(true);
    expect(isValidPasswordHash("b12incompleto")).toBe(false);
  });

  it("escapa o hash para arquivos dotenv", () => {
    expect(escapePasswordHashForDotenv(hash)).toBe(
      "\\$2b\\$12\\$H7msJJ6IVkQjJbaX0LByTuR8PTJpOZW33noXy64R.10iHpM3WYz5u"
    );
  });

  it("aceita o hash escapado quando ele é lido do dotenv", () => {
    const escaped = escapePasswordHashForDotenv(hash);
    expect(normalizePasswordHash(escaped)).toBe(hash);
    expect(isValidPasswordHash(escaped)).toBe(true);
  });
});
