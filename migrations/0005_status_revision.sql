-- Migration number: 0005 	 2026-12-28T07:05:22.183Z
-- Робота № 12: версія статусу для виявлення конфліктів офлайн-змін.
-- Номери 0003 і 0004 зайняті міграціями роботи № 11, тому Wrangler призначив 0005.
-- Наявні та нові завдання отримують 0; тригер додає 1 лише за фактичної зміни статусу
-- (однаково для PATCH /status і для редагування через PUT).
ALTER TABLE tasks ADD COLUMN status_version INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER tasks_status_changed
AFTER UPDATE OF status ON tasks
WHEN NEW.status <> OLD.status
BEGIN
  UPDATE tasks SET status_version = OLD.status_version + 1
  WHERE id = NEW.id;
END;
