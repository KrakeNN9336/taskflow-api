# TaskFlow API

Навчальний REST API для PWA-застосунку TaskFlow на Cloudflare Workers.
Дані демонстраційні (масив із трьох завдань), бази даних немає.
POST-запит лише перевіряє дані й нічого не зберігає.

- Локально: `http://localhost:8787` (`npx wrangler dev`)
- Опубліковано: `https://taskflow-api.siychuk2006.workers.dev`

Усі відповіді мають заголовки `Content-Type: application/json; charset=utf-8`
і `Cache-Control: no-store`. CORS дозволено для `http://localhost:5173`
і `http://127.0.0.1:5173`.

Допустимі значення: статус `todo`, `progress`, `done`;
пріоритет `low`, `medium`, `high`.

## Маршрути

| Метод | URL | Параметри | Успіх |
|---|---|---|---|
| GET | `/api/health` | — | 200 |
| GET | `/api/tasks` | `status`, `priority`, `q`, `limit`, `offset` | 200 |
| GET | `/api/tasks/{id}` | `id` — ціле число | 200 |
| GET | `/api/stats` | — | 200 |
| POST | `/api/tasks/validate` | JSON-тіло завдання | 200 |
| OPTIONS | `/api/...` | CORS preflight | 204 |

### GET /api/health

Перевірка доступності сервера.

```
GET /api/health
```
```json
{ "status": "ok", "service": "taskflow-api" }
```

### GET /api/tasks

Список завдань. Параметри (усі необов'язкові):

- `status` — `todo` | `progress` | `done`;
- `priority` — `low` | `medium` | `high`;
- `q` — пошук у назві та описі (без урахування регістру);
- `limit` — ціле число від 1, `offset` — ціле число від 0.

`total` — кількість знайдених завдань до розбиття на сторінки.

```
GET /api/tasks?priority=high
```
```json
{
  "data": [
    { "id": 2, "title": "Реалізувати Kanban-дошку",
      "description": "Налаштувати колонки за статусами",
      "status": "progress", "priority": "high" }
  ],
  "total": 1
}
```

З `limit` / `offset` відповідь містить ще ці поля:

```
GET /api/tasks?limit=2&offset=1
```
```json
{ "data": [ { "id": 2, "...": "..." }, { "id": 3, "...": "..." } ],
  "total": 3, "limit": 2, "offset": 1 }
```

Помилки: невідомий `status` або `priority`, від'ємний чи нечисловий
`limit` / `offset` — **422**:

```json
{ "error": "Validation Error", "fields": { "priority": "Невідомий пріоритет фільтра." } }
```

### GET /api/tasks/{id}

```
GET /api/tasks/1
```
```json
{ "data": { "id": 1, "title": "Підготувати макет інтерфейсу",
  "description": "Перевірити компоненти Framework7",
  "status": "done", "priority": "medium" } }
```

Помилка: завдання немає — **404** `{ "error": "Not Found", "message": "Завдання не знайдено." }`.

### GET /api/stats

```
GET /api/stats
```
```json
{ "total": 3, "byStatus": { "todo": 1, "progress": 1, "done": 1 } }
```

### POST /api/tasks/validate

Перевіряє завдання без збереження. `title` — 1–120 символів,
`description` — до 500 символів, `status` за замовчуванням `todo`,
`priority` — `medium`.

Запит:
```
POST /api/tasks/validate
Content-Type: application/json

{ "title": "Підготувати практичну роботу", "description": "Перевірити маршрути API",
  "status": "todo", "priority": "high" }
```
Відповідь 200:
```json
{ "valid": true,
  "normalized": { "title": "Підготувати практичну роботу",
    "description": "Перевірити маршрути API", "status": "todo", "priority": "high" },
  "message": "Дані перевірено. Збереження до D1 буде в роботі № 10." }
```

Помилки:

- некоректний JSON або не об'єкт — **400** `{ "error": "Bad Request", "message": "Некоректний JSON." }`;
- дані не пройшли перевірку — **422**:

```json
{ "error": "Validation Error",
  "fields": { "title": "Назва повинна містити від 1 до 120 символів.",
              "priority": "Недопустимий пріоритет завдання." } }
```

### Загальні помилки

- невідомий маршрут — **404** `{ "error": "Not Found", "message": "Маршрут не знайдено." }`;
- непідтримуваний метод (наприклад `DELETE /api/tasks`) — **405** із заголовком `Allow`;
- OPTIONS з недозволеного Origin — **403**.
