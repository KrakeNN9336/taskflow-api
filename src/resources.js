// Робота № 11: CRUD проєктів і завдань з перевіркою власника.
// Адаптація до схеми роботи № 10: ID — текстові UUID (crypto.randomUUID()),
// колонка projectId у БД віддається клієнту як project_id, createdAt/updatedAt заповнює сервер.
import { HttpError, json, body, text } from './http.js';

const statuses = ['todo', 'in_progress', 'done'];
const priorities = ['low', 'medium', 'high'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Білий список: назви таблиць, колонок і SELECT-вирази не беруться із запиту.
const schema = {
	projects: {
		fields: ['name'],
		select: 'id, name, description, owner_id, createdAt, updatedAt',
	},
	tasks: {
		fields: ['title', 'description', 'status', 'priority', 'projectId'],
		select:
			'id, title, description, status, priority, projectId AS project_id, dueDate AS due_date, status_version, owner_id, createdAt, updatedAt',
	},
};

export function assertId(id) {
	if (!uuid.test(id)) throw new HttpError(400, 'Invalid id');
	return id;
}

function choice(value, values) {
	if (!values.includes(value)) throw new HttpError(400, 'Invalid value');
	return value;
}

async function values(db, table, data, owner) {
	// CHECK у БД: name 1–100, title 1–150 символів.
	if (table === 'projects') return [text(data.name, 100)];
	const project = data.project_id ?? null;
	if (project !== null) {
		if (typeof project !== 'string' || !uuid.test(project)) {
			throw new HttpError(400, 'Invalid project');
		}
		const row = await db
			.prepare(
				`SELECT id FROM projects
				 WHERE id = ? AND owner_id = ?`,
			)
			.bind(project, owner)
			.first();
		if (!row) throw new HttpError(404, 'Project not found');
	}
	return [
		text(data.title, 150),
		text(data.description ?? '', 2000, false),
		choice(data.status ?? 'todo', statuses),
		choice(data.priority ?? 'medium', priorities),
		project,
	];
}

export async function resourceRoute(request, db, path, owner) {
	const match = path.match(/^\/api\/(tasks|projects)(?:\/([^/]+))?$/);
	if (!match) throw new HttpError(404, 'Not found');
	const [, table, rawId] = match;
	const id = rawId ?? null;
	if (id !== null) assertId(id);
	const method = request.method;
	const { fields, select } = schema[table];

	if (method === 'GET' && id === null) {
		const { results } = await db
			.prepare(
				`SELECT ${select} FROM ${table}
				 WHERE owner_id = ? ORDER BY createdAt DESC`,
			)
			.bind(owner)
			.all();
		return json(results);
	}

	if (method === 'GET' && id !== null) {
		const row = await db
			.prepare(
				`SELECT ${select} FROM ${table}
				 WHERE id = ? AND owner_id = ?`,
			)
			.bind(id, owner)
			.first();
		if (!row) throw new HttpError(404, 'Not found');
		return json(row);
	}

	if (method === 'POST' && id === null) {
		const v = await values(db, table, await body(request), owner);
		const stamp = new Date().toISOString();
		const placeholders = fields.map(() => '?').join(', ');
		const row = await db
			.prepare(
				`INSERT INTO ${table}
				 (id, ${fields.join(', ')}, owner_id, createdAt, updatedAt)
				 VALUES (?, ${placeholders}, ?, ?, ?) RETURNING ${select}`,
			)
			.bind(crypto.randomUUID(), ...v, owner, stamp, stamp)
			.first();
		return json(row, 201);
	}

	if (method === 'PUT' && id !== null) {
		const v = await values(db, table, await body(request), owner);
		const assignments = fields.map((f) => `${f} = ?`).join(', ');
		// Робота № 12: RETURNING обчислюється до AFTER-тригера і повернув би стару status_version,
		// тому рядок перечитується окремим SELECT у тій самій транзакції (batch).
		const [, reread] = await db.batch([
			db
				.prepare(
					`UPDATE ${table} SET ${assignments}, updatedAt = ?
					 WHERE id = ? AND owner_id = ?`,
				)
				.bind(...v, new Date().toISOString(), id, owner),
			db.prepare(`SELECT ${select} FROM ${table} WHERE id = ? AND owner_id = ?`).bind(id, owner),
		]);
		const row = reread.results[0];
		if (!row) throw new HttpError(404, 'Not found');
		return json(row);
	}

	if (method === 'DELETE' && id !== null) {
		if (table === 'projects') {
			const task = await db
				.prepare(
					`SELECT id FROM tasks
					 WHERE projectId = ? AND owner_id = ? LIMIT 1`,
				)
				.bind(id, owner)
				.first();
			if (task) throw new HttpError(409, 'Project is not empty');
		}
		const result = await db
			.prepare(
				`DELETE FROM ${table}
				 WHERE id = ? AND owner_id = ?`,
			)
			.bind(id, owner)
			.run();
		if (!result.meta.changes) throw new HttpError(404, 'Not found');
		return json({ ok: true });
	}

	throw new HttpError(405, 'Method not allowed');
}
