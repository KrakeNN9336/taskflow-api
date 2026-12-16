import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Робота № 11: тестова D1 отримує ті самі міграції (0001–0004), що й локальна база.
export default defineConfig({
	plugins: [
		cloudflareTest(async () => {
			const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
			return {
				wrangler: { configPath: "./wrangler.jsonc" },
				miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
			};
		}),
	],
	test: {
		setupFiles: ["./test/apply-migrations.js"],
		testTimeout: 30000,
	},
});
