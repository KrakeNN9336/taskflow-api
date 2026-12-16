// Робота № 11: спільні відповіді та перевірки вхідних даних.
export class HttpError extends Error {
	constructor(status, message, headers = {}) {
		super(message);
		this.status = status;
		this.headers = headers;
	}
}

export function json(data, status = 200, headers = {}) {
	return Response.json(data, {
		status,
		headers: { 'Cache-Control': 'no-store', ...headers },
	});
}

export async function body(request) {
	if (!request.headers.get('Content-Type')?.includes('application/json')) {
		throw new HttpError(415, 'Expected JSON');
	}
	let data;
	try {
		data = await request.json();
	} catch {
		throw new HttpError(400, 'Invalid JSON');
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		throw new HttpError(400, 'Expected JSON object');
	}
	return data;
}

export function text(value, max, required = true) {
	if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
		throw new HttpError(400, 'Invalid text');
	}
	return value.trim();
}
