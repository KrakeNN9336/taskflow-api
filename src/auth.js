// Робота № 11: облікові записи, scrypt-хешування паролів і серверні сесії.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { Buffer } from 'node:buffer';
import { HttpError, body, json } from './http.js';

const derive = promisify(scrypt);
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

// Додаткове завдання 2: обмеження частоти спроб входу.
// Ключ — SHA-256 від "email|IP": перебір паролів одного акаунта з однієї адреси
// блокується, а сторонній зловмисник не може заблокувати вхід власнику з іншої мережі.
export const LOGIN_LIMIT = { maxFailures: 5, windowSeconds: 15 * 60, lockSeconds: 15 * 60 };

async function key(password, salt) {
	return derive(password, Buffer.from(salt, 'hex'), 32, {
		N: 16384,
		r: 8,
		p: 5,
		maxmem: 64 * 1024 * 1024,
	});
}

function credentials(data) {
	const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
	const password = data.password;
	if (
		email.length > 254 ||
		!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
		typeof password !== 'string' ||
		password.length < 12 ||
		password.length > 128
	) {
		throw new HttpError(400, 'Invalid email or password');
	}
	return { email, password };
}

function attemptKey(request, email) {
	const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
	return createHash('sha256').update(`${email}|${ip}`).digest('hex');
}

async function assertNotLocked(db, attempt) {
	const row = await db.prepare('SELECT locked_until FROM login_attempts WHERE key = ?').bind(attempt).first();
	const left = (row?.locked_until ?? 0) - now();
	if (left > 0) {
		throw new HttpError(429, 'Too many login attempts', { 'Retry-After': String(left) });
	}
}

async function registerFailure(db, attempt) {
	const t = now();
	const { maxFailures, windowSeconds, lockSeconds } = LOGIN_LIMIT;
	// Нове вікно, якщо попереднє закінчилося; блокування після maxFailures невдач.
	await db
		.prepare(
			`INSERT INTO login_attempts (key, failures, window_start, locked_until)
			 VALUES (?1, 1, ?2, 0)
			 ON CONFLICT(key) DO UPDATE SET
			   failures = CASE WHEN window_start <= ?2 - ?3 THEN 1 ELSE failures + 1 END,
			   window_start = CASE WHEN window_start <= ?2 - ?3 THEN ?2 ELSE window_start END,
			   locked_until = CASE
			     WHEN window_start > ?2 - ?3 AND failures + 1 >= ?4 THEN ?2 + ?5
			     ELSE locked_until END`,
		)
		.bind(attempt, t, windowSeconds, maxFailures, lockSeconds)
		.run();
}

async function startSession(db, user) {
	const token = randomBytes(32).toString('hex');
	await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now()).run();
	await db
		.prepare(
			`INSERT INTO sessions
			 (token_hash, user_id, expires_at) VALUES (?, ?, ?)`,
		)
		.bind(hashToken(token), user.id, now() + 28800)
		.run();
	return { token, user: { id: user.id, email: user.email } };
}

export async function currentUser(request, db) {
	const token = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
	if (!token) throw new HttpError(401, 'Unauthorized');
	const tokenHash = hashToken(token);
	const user = await db
		.prepare(
			`SELECT u.id, u.email
			 FROM sessions s JOIN users u ON s.user_id = u.id
			 WHERE s.token_hash = ? AND s.expires_at > ?`,
		)
		.bind(tokenHash, now())
		.first();
	if (!user) throw new HttpError(401, 'Unauthorized');
	return { ...user, tokenHash };
}

export async function authRoute(request, db, path) {
	const method = request.method;

	if (path === '/api/auth/register' && method === 'POST') {
		const { email, password } = credentials(await body(request));
		const salt = randomBytes(16).toString('hex');
		const passwordHash = (await key(password, salt)).toString('hex');
		const user = { id: crypto.randomUUID(), email };
		const result = await db
			.prepare(
				`INSERT INTO users
				 (id, email, password_hash, salt) VALUES (?, ?, ?, ?)
				 ON CONFLICT(email) DO NOTHING`,
			)
			.bind(user.id, email, passwordHash, salt)
			.run();
		if (!result.meta.changes) {
			throw new HttpError(409, 'Email already registered');
		}
		return json(await startSession(db, user), 201);
	}

	if (path === '/api/auth/login' && method === 'POST') {
		const { email, password } = credentials(await body(request));
		const attempt = attemptKey(request, email);
		await assertNotLocked(db, attempt);
		const user = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
		const actual = await key(password, user?.salt ?? '00'.repeat(16));
		const expected = Buffer.from(user?.password_hash ?? '00'.repeat(32), 'hex');
		if (!timingSafeEqual(actual, expected) || !user) {
			await registerFailure(db, attempt);
			throw new HttpError(401, 'Invalid credentials');
		}
		await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(attempt).run();
		return json(await startSession(db, user));
	}

	if (path === '/api/auth/me' && method === 'GET') {
		const { id, email } = await currentUser(request, db);
		return json({ id, email });
	}

	if (path === '/api/auth/logout' && method === 'POST') {
		const { tokenHash } = await currentUser(request, db);
		await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
		return json({ ok: true });
	}

	throw new HttpError(404, 'Not found');
}
