# TaskFlow API (Cloudflare Workers + D1)

REST API TaskFlow з постійним зберіганням проєктів і завдань у базі Cloudflare D1
(практичні роботи № 9–10). Працює **лише локально** (`npx wrangler dev`):
контролю доступу ще немає, тому `wrangler deploy` не виконується.

## Запуск

```
npm install
npx wrangler d1 migrations apply taskflow-db --local
npx wrangler dev --port 8787
```

Binding `DB` → база `taskflow-db` (`wrangler.jsonc`). Міграції: `migrations/0001_initial.sql`
(таблиці `projects`, `tasks`), `migrations/0002_add_due_date.sql` (поле `dueDate`).

## Маршрути

| Метод | Маршрут | Успіх |
|---|---|---|
| GET | `/api/health` | 200 `{"status":"ok","database":"connected"}` |
| GET | `/api/projects`, `/api/tasks` | 200 `{"data":[...]}` |
| GET | `/api/projects/:id`, `/api/tasks/:id` | 200 `{"data":{...}}` |
| POST | `/api/projects`, `/api/tasks` | 201 `{"data":{...}}` |
| PUT | `/api/projects/:id`, `/api/tasks/:id` | 200 `{"data":{...}}` |
| DELETE | `/api/projects/:id`, `/api/tasks/:id` | 204 без тіла |
| GET | `/api/statistics` | 200 `{"data":{"total":3,"byStatus":{...}}}` |
| OPTIONS | будь-який | 204 + CORS для `localhost:5173` |

Параметри `GET /api/tasks` (необов'язкові): `status` (`todo`, `in_progress`, `done`),
`q` (пошук у назві, 1–100 символів), `limit` (1–100) і `offset` (0–10000).
З `limit`/`offset` відповідь містить `pagination: {limit, offset, total}`.

Тіло завдання: `title` (1–150), `description` (до 2000), `status`, `priority`
(`low`, `medium`, `high`), `projectId` (UUID проєкту або `null`), `dueDate`
(`YYYY-MM-DD` або `null`). Тіло проєкту: `name` (1–100), `description`.

## Помилки

Формат `{"error":"..."}`: 400 — невалідні дані або JSON, 403 — недозволений Origin,
404 — запис чи маршрут не знайдено, 405 — метод не підтримується,
415 — немає `Content-Type: application/json`, 500 — внутрішня помилка.
Після видалення проєкту його завдання залишаються з `projectId = null`.
