// Робота № 11: автотести автентифікації та ізоляції записів власників.
import { SELF, env } from "cloudflare:test";
import { describe, it, expect } from "vitest";

const BASE = "http://localhost:8787/api";
const PASSWORD = "Lab-only-pass-2026!";
let counter = 0;

async function call(path, { method = "GET", token, data, headers = {} } = {}) {
	const response = await SELF.fetch(`${BASE}${path}`, {
		method,
		headers: {
			...(data !== undefined ? { "Content-Type": "application/json" } : {}),
			...(token ? { Authorization: `Bearer ${token}` } : {}),
			...headers,
		},
		...(data !== undefined ? { body: JSON.stringify(data) } : {}),
	});
	const text = await response.text();
	return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}

async function register(prefix = "user") {
	counter += 1;
	const email = `${prefix}-${counter}-${Date.now()}@example.test`;
	const res = await call("/auth/register", { method: "POST", data: { email, password: PASSWORD } });
	expect(res.status).toBe(201);
	return { email, token: res.body.token, id: res.body.user.id };
}

const task = (extra = {}) => ({
	title: "Task A",
	description: "Lab",
	status: "todo",
	priority: "medium",
	project_id: null,
	...extra,
});

describe("TaskFlow auth API", () => {
	it("GET /api/health -> 200 без сесії", async () => {
		const res = await call("/health");
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ ok: true });
	});

	it("пароль зберігається як scrypt із сіллю, токен — лише як SHA-256", async () => {
		const a = await register("hash");
		const user = await env.DB.prepare("SELECT password_hash, salt FROM users WHERE id = ?").bind(a.id).first();
		expect(user.password_hash).toMatch(/^[0-9a-f]{64}$/);
		expect(user.salt).toMatch(/^[0-9a-f]{32}$/);
		expect(user.password_hash).not.toContain(PASSWORD);
		const { results } = await env.DB.prepare("SELECT token_hash FROM sessions WHERE user_id = ?").bind(a.id).all();
		expect(results).toHaveLength(1);
		expect(results[0].token_hash).not.toBe(a.token);
	});

	it("однаковий пароль у двох акаунтах дає різні хеші (сіль)", async () => {
		const a = await register("salt");
		const b = await register("salt");
		const rows = await env.DB.prepare("SELECT password_hash FROM users WHERE id IN (?, ?)").bind(a.id, b.id).all();
		expect(rows.results[0].password_hash).not.toBe(rows.results[1].password_hash);
	});

	it("приватні маршрути без токена -> 401, приватні відповіді не кешуються", async () => {
		const res = await call("/tasks");
		expect(res.status).toBe(401);
		const a = await register("cache");
		const ok = await call("/tasks", { token: a.token });
		expect(ok.headers.get("Cache-Control")).toBe("no-store");
	});

	// Додаткове завдання 3: клієнтське поле owner_id не дозволяє передати запис іншому користувачу.
	it("owner_id із JSON ігнорується: запис не можна передати іншому користувачу", async () => {
		const a = await register("owner-a");
		const b = await register("owner-b");
		const created = await call("/tasks", {
			method: "POST",
			token: a.token,
			data: task({ title: "Spoof create", owner_id: b.id }),
		});
		expect(created.status).toBe(201);
		expect(created.body.owner_id).toBe(a.id);

		const updated = await call(`/tasks/${created.body.id}`, {
			method: "PUT",
			token: a.token,
			data: task({ title: "Spoof update", owner_id: b.id }),
		});
		expect(updated.status).toBe(200);
		expect(updated.body.owner_id).toBe(a.id);

		const listB = await call("/tasks", { token: b.token });
		expect(listB.body.map((t) => t.id)).not.toContain(created.body.id);
		expect((await call(`/tasks/${created.body.id}`, { token: b.token })).status).toBe(404);

		const projectSpoof = await call("/projects", {
			method: "POST",
			token: a.token,
			data: { name: "Spoof project", owner_id: b.id },
		});
		expect(projectSpoof.body.owner_id).toBe(a.id);
	});

	it("чужий запис і чужий проєкт -> 404 (IDOR/BOLA)", async () => {
		const a = await register("idor-a");
		const b = await register("idor-b");
		const project = await call("/projects", { method: "POST", token: a.token, data: { name: "A project" } });
		const t = await call("/tasks", { method: "POST", token: a.token, data: task({ project_id: project.body.id }) });
		expect(t.status).toBe(201);
		const path = `/tasks/${t.body.id}`;
		expect((await call(path, { token: b.token })).status).toBe(404);
		expect((await call(path, { method: "PUT", token: b.token, data: task() })).status).toBe(404);
		expect((await call(path, { method: "DELETE", token: b.token })).status).toBe(404);
		const foreign = await call("/tasks", { method: "POST", token: b.token, data: task({ project_id: project.body.id }) });
		expect(foreign.status).toBe(404);
		expect((await call(`/projects/${project.body.id}`, { method: "DELETE", token: a.token })).status).toBe(409);
	});

	it("вихід робить токен недійсним", async () => {
		const a = await register("logout");
		expect((await call("/auth/logout", { method: "POST", token: a.token })).status).toBe(200);
		expect((await call("/auth/me", { token: a.token })).status).toBe(401);
	});

	// Додаткове завдання 2: після 5 невдалих спроб вхід блокується на 15 хвилин (429 + Retry-After).
	it("обмеження частоти спроб входу -> 429", async () => {
		const a = await register("limit");
		const wrong = { email: a.email, password: "Wrong-password-000" };
		for (let i = 0; i < 5; i += 1) {
			expect((await call("/auth/login", { method: "POST", data: wrong })).status).toBe(401);
		}
		const locked = await call("/auth/login", { method: "POST", data: { email: a.email, password: PASSWORD } });
		expect(locked.status).toBe(429);
		expect(Number(locked.headers.get("Retry-After"))).toBeGreaterThan(0);
	});
});
