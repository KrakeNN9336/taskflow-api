// Робота № 12: зміна лише статусу завдання з перевіркою версії (PATCH /api/tasks/{id}/status).
import { body, HttpError, json } from './http.js';

const statuses = ['todo', 'in_progress', 'done'];

export async function changeStatus(request, db, id, owner) {
	if (request.method !== 'PATCH') {
		throw new HttpError(405, 'Method not allowed');
	}
	const { status, version } = await body(request);
	if (!statuses.includes(status) || !Number.isSafeInteger(version) || version < 0) {
		throw new HttpError(400, 'Invalid status or version');
	}

	// Один умовний UPDATE: id, власник і версія мають збігтися. Версію збільшує тригер
	// tasks_status_changed. updatedAt змінюється лише разом зі статусом.
	const result = await db
		.prepare(
			`UPDATE tasks
			 SET status = ?1, updatedAt = CASE WHEN status = ?1 THEN updatedAt ELSE ?2 END
			 WHERE id = ?3 AND owner_id = ?4 AND status_version = ?5`,
		)
		.bind(status, new Date().toISOString(), id, owner, version)
		.run();
	if (result.meta.changes) return json({ ok: true });

	// Рядок не знайдено: повтор успішної дії (200), конфлікт (409) або недоступна картка (404).
	const task = await db
		.prepare('SELECT status FROM tasks WHERE id = ? AND owner_id = ?')
		.bind(id, owner)
		.first();
	if (!task) throw new HttpError(404, 'Task not found');
	if (task.status === status) return json({ ok: true });
	throw new HttpError(409, 'Status changed on the server');
}
