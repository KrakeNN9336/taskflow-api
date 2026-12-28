// Робота № 11: нова точка входу API. Старі незахищені маршрути d1-api.js вимкнено,
// усі запити до /api/tasks і /api/projects проходять перевірку сесії.
import { HttpError, json } from './http.js';
import { authRoute, currentUser } from './auth.js';
import { resourceRoute, assertId } from './resources.js';
import { changeStatus } from './status.js';

export default {
	async fetch(request, env) {
		try {
			const path = new URL(request.url).pathname;
			if (path === '/api/health' && request.method === 'GET') {
				return json({ ok: true });
			}
			if (path.startsWith('/api/auth/')) {
				return await authRoute(request, env.DB, path);
			}
			if (/^\/api\/(tasks|projects)(?:\/|$)/.test(path)) {
				const user = await currentUser(request, env.DB);
				// Робота № 12: окремий маршрут зміни статусу; власник — із перевіреної сесії.
				const statusPath = path.match(/^\/api\/tasks\/([^/]+)\/status$/);
				if (statusPath) {
					return await changeStatus(request, env.DB, assertId(statusPath[1]), user.id);
				}
				return await resourceRoute(request, env.DB, path, user.id);
			}
			return json({ error: 'Not found' }, 404);
		} catch (error) {
			if (error instanceof HttpError) {
				return json({ error: error.message }, error.status, error.headers);
			}
			console.error('Request failed', error.name);
			return json({ error: 'Internal server error' }, 500);
		}
	},
};
