// Тести шаблону Hello World замінено на перевірку маршрутів TaskFlow API.
import { SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";

const BASE = "http://localhost:8787";

describe("TaskFlow API", () => {
	it("GET /api/health -> 200", async () => {
		const response = await SELF.fetch(`${BASE}/api/health`);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ status: "ok", service: "taskflow-api" });
	});

	it("GET /api/tasks -> total = 3", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks`);
		expect((await response.json()).total).toBe(3);
	});

	it("GET /api/tasks/999 -> 404", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks/999`);
		expect(response.status).toBe(404);
	});

	it("POST /api/tasks/validate з порожньою назвою -> 422", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks/validate`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "   " }),
		});
		expect(response.status).toBe(422);
	});

	it("DELETE /api/tasks -> 405", async () => {
		const response = await SELF.fetch(`${BASE}/api/tasks`, { method: "DELETE" });
		expect(response.status).toBe(405);
	});
});
