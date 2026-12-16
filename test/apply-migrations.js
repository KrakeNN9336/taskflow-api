// Застосовує міграції до ізольованої тестової D1 перед кожним файлом тестів.
import { applyD1Migrations, env } from "cloudflare:test";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
