-- Migration number: 0004 	 2026-12-16T06:35:00.000Z
-- Робота № 11, додаткове завдання 2: лічильник невдалих спроб входу.
-- key — SHA-256 від "email|IP" (сирі email та IP не зберігаються).
CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);
