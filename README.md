# TaskFlow API (Cloudflare Workers + D1)

REST API TaskFlow з обліковими записами, серверними сесіями та контролем власника записів
(практичні роботи № 9–11). Працює **лише локально** (`npx wrangler dev`); `--remote` і
`wrangler deploy` у цій роботі не виконуються.

## Запуск

```
npm install
npx wrangler d1 migrations apply DB --local
npx wrangler dev --port 8787
```

Binding `DB` → база `taskflow-db` (`wrangler.jsonc`), прапорець `nodejs_compat` для `node:crypto`.

Міграції:

- `0001_initial.sql` — таблиці `projects`, `tasks`;
- `0002_add_due_date.sql` — поле `dueDate`;
- `0003_auth.sql` — `users`, `sessions`, поле `owner_id` у `projects` і `tasks`;
- `0004_login_attempts.sql` — лічильник невдалих спроб входу.

## Файли

| Файл | Призначення |
|---|---|
| `src/index.js` | точка входу, маршрутизація, обробка помилок |
| `src/http.js` | `HttpError`, JSON-відповіді з `Cache-Control: no-store`, перевірки тіла |
| `src/auth.js` | реєстрація, вхід (scrypt N=16384, r=8, p=5), сесії (SHA-256 токена, 8 год), вихід, ліміт спроб |
| `src/resources.js` | CRUD `tasks` і `projects` з `WHERE owner_id = ?` |
| `test/index.spec.js` | автотести Vitest (`npx vitest run`) |
| `test/api-scenarios.mjs` | сценарії 1–17 з таблиці перевірок (`node test/api-scenarios.mjs`) |

## Маршрути

| Метод і маршрут | Результат |
|---|---|
| `GET /api/health` | 200 `{"ok":true}` |
| `POST /api/auth/register` | 201 `{token, user}`; 409 — email зайнятий |
| `POST /api/auth/login` | 200 `{token, user}`; 401 — невірні дані; 429 — забагато спроб |
| `GET /api/auth/me` | 200 `{id, email}` |
| `POST /api/auth/logout` | 200 `{"ok":true}` |
| `GET /api/tasks`, `/api/projects` | масив записів поточного власника |
| `POST /api/tasks`, `/api/projects` | 201 новий запис |
| `GET / PUT / DELETE /api/{tasks\|projects}/{id}` | запис / оновлення / `{"ok":true}`; чужий або неіснуючий — 404 |

Приватні маршрути вимагають `Authorization: Bearer <token>`, інакше 401.
Тіло завдання: `title`, `description`, `status` (`todo`, `in_progress`, `done`),
`priority` (`low`, `medium`, `high`), `project_id` (UUID власного проєкту або `null`).
Поле `owner_id` у JSON ігнорується: власник береться із сесії.
Видалення проєкту із завданнями — 409.

## Обмеження спроб входу

Ключ — SHA-256 від `email|IP`. Після 5 невдалих спроб за 15 хвилин вхід блокується на 15 хвилин
(429 і заголовок `Retry-After`). Успішний вхід скидає лічильник.
