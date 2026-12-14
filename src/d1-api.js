const origins = new Set([
  'http://localhost:5173', 'http://127.0.0.1:5173',
]);

const resources = {
  projects: ['name', 'description'],
  // Додаткове завдання 3: поле dueDate (міграція 0002_add_due_date.sql).
  tasks: ['title', 'description', 'status', 'priority', 'projectId', 'dueDate'],
};

// Додаткові завдання 1, 4: спільний перелік статусів.
const STATUSES = ['todo', 'in_progress', 'done'];

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function textField(value, name, max, required = false) {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${name}: expected string`);
  }
  const s = value.trim();
  if ((required && !s) || s.length > max) {
    throw new ApiError(400, `${name}: invalid length`);
  }
  return s;
}

async function readBody(request) {
  if (!request.headers.get('Content-Type')?.includes('application/json')) {
    throw new ApiError(415, 'Expected application/json');
  }
  let body;
  try { body = await request.json(); }
  catch { throw new ApiError(400, 'Invalid JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'Expected JSON object');
  }
  return body;
}

// Додаткове завдання 3: дата у форматі YYYY-MM-DD або null.
function dueDateField(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, 'Invalid dueDate');
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, 'Invalid dueDate');
  }
  return value;
}

async function validate(db, resource, input) {
  const description = textField(input.description ?? '', 'description', 2000);
  if (resource === 'projects') {
    return { name: textField(input.name, 'name', 100, true), description };
  }
  const title = textField(input.title, 'title', 150, true);
  const status = input.status ?? 'todo';
  const priority = input.priority ?? 'medium';
  if (!['todo', 'in_progress', 'done'].includes(status)) {
    throw new ApiError(400, 'Invalid status');
  }
  if (!['low', 'medium', 'high'].includes(priority)) {
    throw new ApiError(400, 'Invalid priority');
  }
  const projectId = input.projectId ?? null;
  if (projectId !== null) {
    if (typeof projectId !== 'string' || !projectId) {
      throw new ApiError(400, 'Invalid projectId');
    }
    const project = await db.prepare('SELECT id FROM projects WHERE id = ?')
      .bind(projectId).first();
    if (!project) throw new ApiError(400, 'Project not found');
  }
  const dueDate = dueDateField(input.dueDate); // Додаткове завдання 3
  return { title, description, status, priority, projectId, dueDate };
}

// Додаткове завдання 5: ціле число в заданих межах.
function intParam(params, name, min, max) {
  const raw = params.get(name);
  if (raw === null) return null;
  if (!/^\d+$/.test(raw)) throw new ApiError(400, `${name}: expected integer`);
  const value = Number(raw);
  if (value < min || value > max) {
    throw new ApiError(400, `${name}: must be between ${min} and ${max}`);
  }
  return value;
}

// Додаткові завдання 1, 2, 5: фільтр за статусом, пошук LIKE і пагінація.
// Умови SQL — лише фіксовані фрагменти, значення передаються через bind().
async function listTasks(db, params, json) {
  const where = [];
  const values = [];

  const status = params.get('status');
  if (status !== null) {
    if (!STATUSES.includes(status)) throw new ApiError(400, 'Invalid status filter');
    where.push('status = ?');
    values.push(status);
  }

  const q = params.get('q');
  if (q !== null) {
    const search = q.trim();
    if (!search || search.length > 100) throw new ApiError(400, 'q: invalid length');
    // Екрануємо %, _ і \, щоб вони шукалися як звичайні символи.
    const pattern = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push("title LIKE ? ESCAPE '\\'");
    values.push(pattern);
  }

  const limit = intParam(params, 'limit', 1, 100);
  const offset = intParam(params, 'offset', 0, 10000);
  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';

  if (limit === null && offset === null) {
    const result = await db.prepare(
      `SELECT * FROM tasks${whereSql} ORDER BY createdAt DESC, id DESC`
    ).bind(...values).all();
    return json({ data: result.results });
  }

  const pageLimit = limit ?? 20;
  const pageOffset = offset ?? 0;
  const [rows, count] = await db.batch([
    db.prepare(
      `SELECT * FROM tasks${whereSql} ORDER BY createdAt DESC, id DESC LIMIT ? OFFSET ?`
    ).bind(...values, pageLimit, pageOffset),
    db.prepare(`SELECT COUNT(*) AS total FROM tasks${whereSql}`).bind(...values),
  ]);
  return json({
    data: rows.results,
    pagination: { limit: pageLimit, offset: pageOffset, total: count.results[0].total },
  });
}

// Додаткове завдання 4: статистика через GROUP BY status.
async function statistics(db, json) {
  const result = await db.prepare(
    'SELECT status, COUNT(*) AS count FROM tasks GROUP BY status'
  ).all();
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  let total = 0;
  for (const row of result.results) {
    byStatus[row.status] = row.count;
    total += row.count;
  }
  return json({ data: { total, byStatus } });
}

async function crud(request, db, resource, id, json) {
  // Table and column names come only from the fixed allowlist.
  const fields = resources[resource];
  const method = request.method;

  if (method === 'GET' && !id) {
    // Додаткові завдання 1, 2, 5: параметри списку завдань.
    if (resource === 'tasks') {
      return listTasks(db, new URL(request.url).searchParams, json);
    }
    const result = await db.prepare(
      `SELECT * FROM ${resource} ORDER BY createdAt DESC, id DESC`
    ).all();
    return json({ data: result.results });
  }

  if (method === 'GET' && id) {
    const row = await db.prepare(`SELECT * FROM ${resource} WHERE id = ?`)
      .bind(id).first();
    if (!row) throw new ApiError(404, 'Not found');
    return json({ data: row });
  }

  if (method === 'POST' && !id) {
    const body = await validate(db, resource, await readBody(request));
    const now = new Date().toISOString();
    const values = fields.map(key => body[key]);
    const columns = ['id', ...fields, 'createdAt', 'updatedAt'];
    const marks = columns.map(() => '?').join(', ');
    const row = await db.prepare(
      `INSERT INTO ${resource} (${columns.join(', ')})
       VALUES (${marks}) RETURNING *`
    ).bind(crypto.randomUUID(), ...values, now, now).first();
    return json({ data: row }, 201);
  }

  if (method === 'PUT' && id) {
    const body = await validate(db, resource, await readBody(request));
    const assignments = fields.map(key => `${key} = ?`).join(', ');
    const row = await db.prepare(
      `UPDATE ${resource} SET ${assignments}, updatedAt = ?
       WHERE id = ? RETURNING *`
    ).bind(...fields.map(key => body[key]), new Date().toISOString(), id)
      .first();
    if (!row) throw new ApiError(404, 'Not found');
    return json({ data: row });
  }

  if (method === 'DELETE' && id) {
    const result = await db.prepare(`DELETE FROM ${resource} WHERE id = ?`)
      .bind(id).run();
    // Додаткове завдання 6: окремий випадок видалення неіснуючого запису.
    if (!result.meta.changes) throw new ApiError(404, 'Not found');
    return new Response(null, { status: 204, headers: json.headers });
  }

  throw new ApiError(405, 'Method not allowed');
}

export async function handleApi(request, env) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  });
  if (origins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  json.headers = headers;

  try {
    if (origin && !origins.has(origin)) {
      throw new ApiError(403, 'Origin not allowed');
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    const path = new URL(request.url).pathname;
    if (path === '/api/health' && request.method === 'GET') {
      await env.DB.prepare('SELECT 1 AS ok').first();
      return json({ status: 'ok', database: 'connected' });
    }
    // Додаткове завдання 4: маршрут статистики.
    if (path === '/api/statistics' || path === '/api/statistics/') {
      if (request.method !== 'GET') throw new ApiError(405, 'Method not allowed');
      return await statistics(env.DB, json);
    }
    const match = /^\/api\/(projects|tasks)(?:\/([^/]+))?\/?$/.exec(path);
    if (!match) throw new ApiError(404, 'Route not found');
    return await crud(request, env.DB, match[1], match[2], json);
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: error.message }, error.status);
    }
    console.error(error);
    return json({ error: 'Internal server error' }, 500);
  }
}
