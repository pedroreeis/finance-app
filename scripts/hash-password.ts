import bcrypt from "bcryptjs";
import { escapePasswordHashForDotenv } from "../src/lib/password";

async function main() {
  const password = process.argv[2];

  if (!password || password.length < 10) {
    console.error("Uso: npm run password:hash -- 'uma-senha-com-10-ou-mais-caracteres'");
    process.exitCode = 1;
    return;
  }

  const hash = await bcrypt.hash(password, 12);
  console.log("Cole esta linha no arquivo .env ou .env.local:");
  console.log(`APP_PASSWORD_HASH=${escapePasswordHashForDotenv(hash)}`);
  console.log("\nEm painéis de hospedagem, use somente o valor abaixo, sem barras invertidas:");
  console.log(hash);
}

void main();
