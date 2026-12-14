// Робота № 10: базові перевірки маршрутизації D1 API (не потребують даних у таблицях).
import { SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";

const BASE = "http://localhost:8787";

describe("TaskFlow D1 API", () => {
	it("GET /api/health -> 200", async () => {
		const response = await SELF.fetch(`${BASE}/api/health`);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ status: "ok", database: "connected" });
	});

	it("невідомий маршрут -> 404", async () => {
		const response = await SELF.fetch(`${BASE}/api/unknown`);
		expect(response.status).toBe(404);
	});

	it("POST без Content-Type -> 415", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks`, { method: "POST", body: "{}" });
		expect(response.status).toBe(415);
	});

	it("POST з некоректним JSON -> 400", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{bad",
		});
		expect(response.status).toBe(400);
	});

	it("недозволений Origin -> 403", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks`, { headers: { Origin: "http://evil.test" } });
		expect(response.status).toBe(403);
	});
});
