# TaskFlow API (Cloudflare Workers + D1)

REST API TaskFlow з обліковими записами, серверними сесіями та контролем власника записів
і версією статусу для офлайн-дошки (практичні роботи № 9–12). Публікується командою
`npx wrangler deploy` із цього репозиторію після збірки клієнта; Worker має назву `taskflow-s44-12`.

## Розташування каталогів

Клієнт — окремий репозиторій [My-app](https://github.com/KrakeNN9336/My-app). Worker бере його збірку з
`../PZ 2.2/my-app/dist`, тому клонуйте обидва репозиторії поруч саме в такі каталоги:

```
git clone -b practical-12-release https://github.com/KrakeNN9336/taskflow-api
git clone -b practical-12-release https://github.com/KrakeNN9336/My-app "PZ 2.2"
cd "PZ 2.2/my-app"
npm ci
npm run build
```

## Запуск

```
npm install
npx wrangler d1 migrations apply DB --local
npm run local
```

`npm run local` запускає `wrangler dev` на `http://127.0.0.1:8787`. Перед цим зберіть клієнт
(`npm run build` у `../PZ 2.2/my-app`): Worker віддає його каталог `dist`. Автотести — `npm test`.

## Одна адреса для клієнта й API

Один Worker обслуговує статичні файли та API (`assets` у `wrangler.jsonc`), тому клієнт звертається
за відносним шляхом `/api` і CORS не потрібен:

- `/api` і `/api/*` завжди йдуть до Worker (`run_worker_first`), невідомий маршрут — JSON 404;
- решта шляхів — файли з `../PZ 2.2/my-app/dist`; якщо файла немає, повертається `index.html`.

## Публікація

Спершу зберіть клієнт, потім із цього каталогу:

```
npx wrangler d1 migrations list DB --remote
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

`database_id` у `wrangler.jsonc` має належати вашому обліковому запису Cloudflare. Дані локальної D1
у хмару не переносяться.

Binding `DB` → база `taskflow-db` (`wrangler.jsonc`), прапорець `nodejs_compat` для `node:crypto`.

Міграції:

- `0001_initial.sql` — таблиці `projects`, `tasks`;
- `0002_add_due_date.sql` — поле `dueDate`;
- `0003_auth.sql` — `users`, `sessions`, поле `owner_id` у `projects` і `tasks`;
- `0004_login_attempts.sql` — лічильник невдалих спроб входу;
- `0005_status_revision.sql` — поле `status_version` і тригер `tasks_status_changed`.

## Файли

| Файл | Призначення |
|---|---|
| `src/index.js` | точка входу, маршрутизація, обробка помилок |
| `src/http.js` | `HttpError`, JSON-відповіді з `Cache-Control: no-store`, перевірки тіла |
| `src/auth.js` | реєстрація, вхід (scrypt N=16384, r=8, p=5), сесії (SHA-256 токена, 8 год), вихід, ліміт спроб |
| `src/resources.js` | CRUD `tasks` і `projects` з `WHERE owner_id = ?` |
| `src/status.js` | зміна статусу завдання з перевіркою версії |
| `test/index.spec.js` | автотести Vitest (`npm test`) |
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
| `PATCH /api/tasks/{id}/status` | 200 `{"ok":true}`; 409 — статус уже змінено; 404 — недоступне завдання |

Приватні маршрути вимагають `Authorization: Bearer <token>`, інакше 401.
Тіло завдання: `title`, `description`, `status` (`todo`, `in_progress`, `done`),
`priority` (`low`, `medium`, `high`), `project_id` (UUID власного проєкту або `null`).
Поле `owner_id` у JSON ігнорується: власник береться із сесії.
Видалення проєкту із завданнями — 409.

## Версія статусу

`status_version` у завданні починається з 0 і збільшується тригером на 1 лише тоді, коли статус
справді змінився (через `PATCH .../status` або `PUT`). Значення з JSON у POST і PUT ігнорується.

```
PATCH /api/tasks/{id}/status
{"status":"in_progress","version":0}
```

- версія збігається — 200, статус змінено;
- версія застаріла, але цільовий статус уже досягнуто (повтор) — 200, версія не зростає;
- версія застаріла, статус інший — 409, стан сервера не змінюється;
- завдання чуже або видалене — 404; некоректні `status`, `version` чи `id` — 400; інший метод — 405.

## Обмеження спроб входу

Ключ — SHA-256 від `email|IP`. Після 5 невдалих спроб за 15 хвилин вхід блокується на 15 хвилин
(429 і заголовок `Retry-After`). Успішний вхід скидає лічильник.
