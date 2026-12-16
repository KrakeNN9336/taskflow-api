// Робота № 11: сценарії 1–17 з таблиці перевірок (аналог колекції Postman).
// Запуск (Worker має працювати: npx wrangler dev --port 8787):
//   node test/api-scenarios.mjs [base] [--json out.json]
// Токени зберігаються лише в пам'яті процесу і у виводі маскуються.
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:8787/api';
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const PASSWORD = 'Lab-only-pass-2026!';
const run = Date.now().toString(36);
const emailA = `postman-a-${run}@example.test`;
const emailB = `postman-b-${run}@example.test`;
const vars = {};
const results = [];

const mask = (value) =>
	JSON.stringify(value ?? null)
		.replace(/"token":"[a-f0-9]{64}"/g, '"token":"••••"')
		.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-([0-9a-f]{12})/g, (m) => `${m.slice(0, 8)}…`);

async function call(method, path, { token, data } = {}) {
	const response = await fetch(`${base}${path}`, {
		method,
		headers: {
			...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		...(data !== undefined ? { body: JSON.stringify(data) } : {}),
	});
	const text = await response.text();
	return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}

async function check(no, scenario, expected, request, verify = () => true) {
	const res = await request();
	const ok = res.status === expected && verify(res);
	results.push({ no, scenario, expected, actual: res.status, ok, response: mask(res.body).slice(0, 90) });
	return res;
}

const task = (extra = {}) => ({ title: 'Task A', description: 'Lab', status: 'todo', priority: 'medium', project_id: null, ...extra });

await check('1', 'POST /auth/register, новий email (A)', 201, () =>
	call('POST', '/auth/register', { data: { email: emailA, password: PASSWORD } }));
const regB = await call('POST', '/auth/register', { data: { email: emailB, password: PASSWORD } });
vars.tokenB = regB.body.token;
await check('2', 'Повторна реєстрація того ж email', 409, () =>
	call('POST', '/auth/register', { data: { email: emailA, password: PASSWORD } }));
await check('3', 'POST /auth/login, неправильний пароль', 401, () =>
	call('POST', '/auth/login', { data: { email: emailA, password: 'Wrong-password-000' } }));
const login = await check('4', 'POST /auth/login, правильний пароль', 200, () =>
	call('POST', '/auth/login', { data: { email: emailA, password: PASSWORD } }), (r) => /^[a-f0-9]{64}$/.test(r.body.token));
vars.tokenA = login.body.token;
await check('5', 'GET /tasks без токена', 401, () => call('GET', '/tasks'));
await check('6', 'GET /auth/me з tokenA', 200, () => call('GET', '/auth/me', { token: vars.tokenA }), (r) => r.body.email === emailA);
const project = await call('POST', '/projects', { token: vars.tokenA, data: { name: 'Project A' } });
const created = await check('7', 'POST /projects і /tasks з tokenA', 201, async () => {
	const t = await call('POST', '/tasks', { token: vars.tokenA, data: task({ project_id: project.body.id }) });
	return project.status === 201 ? t : project;
});
vars.idA = created.body.id;
vars.projectA = project.body.id;
await check('8', 'GET /tasks з tokenB', 200, () => call('GET', '/tasks', { token: vars.tokenB }), (r) => Array.isArray(r.body) && !r.body.some((t) => t.id === vars.idA));
results.at(-1).expected = '200, немає записів A';
await check('9', 'GET /tasks/{idA} з tokenB', 404, () => call('GET', `/tasks/${vars.idA}`, { token: vars.tokenB }));
await check('10', 'PUT /tasks/{idA} з tokenB', 404, () => call('PUT', `/tasks/${vars.idA}`, { token: vars.tokenB, data: task({ title: 'Hacked' }) }));
await check('11', 'DELETE /tasks/{idA} з tokenB', 404, () => call('DELETE', `/tasks/${vars.idA}`, { token: vars.tokenB }));
await check('12', 'POST /tasks з чужим project_id (tokenB)', 404, () =>
	call('POST', '/tasks', { token: vars.tokenB, data: task({ project_id: vars.projectA }) }));
await check('13', 'PUT /tasks/{idA} з tokenA', 200, () =>
	call('PUT', `/tasks/${vars.idA}`, { token: vars.tokenA, data: task({ status: 'in_progress', project_id: vars.projectA }) }), (r) => r.body.status === 'in_progress');
await check('14', 'DELETE /projects/{idA} з завданням', 409, () => call('DELETE', `/projects/${vars.projectA}`, { token: vars.tokenA }));
await check('15', 'POST /auth/logout з tokenA', 200, () => call('POST', '/auth/logout', { token: vars.tokenA }));
await check('16', 'GET /auth/me зі старим tokenA', 401, () => call('GET', '/auth/me', { token: vars.tokenA }));
await check('17', 'GET /tasks з вигаданим токеном', 401, () => call('GET', '/tasks', { token: 'f'.repeat(64) }));

// Додаткові перевірки: зміна пріоритету, видалення власного завдання, no-store, owner_id, ліміт входу.
const relogin = await call('POST', '/auth/login', { data: { email: emailA, password: PASSWORD } });
vars.tokenA = relogin.body.token;
await check('Д1', 'PUT /tasks/{idA}: priority = high (tokenA)', 200, () =>
	call('PUT', `/tasks/${vars.idA}`, { token: vars.tokenA, data: task({ priority: 'high', project_id: vars.projectA }) }), (r) => r.body.priority === 'high');
await check('Д2', 'GET /tasks: Cache-Control приватної відповіді', 200, () => call('GET', '/tasks', { token: vars.tokenA }), (r) => r.headers.get('cache-control') === 'no-store');
results.at(-1).response = 'Cache-Control: no-store';
await check('Д3', 'POST /tasks з owner_id акаунта B (tokenA)', 201, () =>
	call('POST', '/tasks', { token: vars.tokenA, data: task({ title: 'Spoof', owner_id: regB.body.user.id }) }), (r) => r.body.owner_id === relogin.body.user.id);
results.at(-1).expected = '201, owner_id = A';
vars.spoof = results.length;
await check('Д4', 'DELETE власного завдання (tokenA)', 200, () => call('DELETE', `/tasks/${vars.idA}`, { token: vars.tokenA }));
await check('Д5', 'GET /tasks/{idA} після видалення', 404, () => call('GET', `/tasks/${vars.idA}`, { token: vars.tokenA }));
for (let i = 0; i < 5; i += 1) await call('POST', '/auth/login', { data: { email: emailB, password: 'Wrong-password-000' } });
await check('Д6', '6-та спроба входу після 5 невдалих (B)', 429, () =>
	call('POST', '/auth/login', { data: { email: emailB, password: PASSWORD } }), (r) => Number(r.headers.get('retry-after')) > 0);
results.at(-1).expected = '429 + Retry-After';

const width = { no: 4, scenario: 46, expected: 22, actual: 6 };
console.log(`base = ${base}`);
console.log(`A = ${emailA}, B = ${emailB}\n`);
console.log(['№'.padEnd(width.no), 'Сценарій'.padEnd(width.scenario), 'Очікування'.padEnd(width.expected), 'Факт'.padEnd(width.actual), 'Результат'].join(' '));
for (const r of results) {
	console.log([String(r.no).padEnd(width.no), r.scenario.padEnd(width.scenario), String(r.expected).padEnd(width.expected), String(r.actual).padEnd(width.actual), r.ok ? 'PASS' : 'FAIL'].join(' '));
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ base, emailA, emailB, results }, null, 2));
process.exitCode = failed ? 1 : 0;
