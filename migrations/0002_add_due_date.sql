-- Migration number: 0002
-- Додаткове завдання 3: дедлайн завдання (YYYY-MM-DD або NULL).
ALTER TABLE tasks ADD COLUMN dueDate TEXT
  CHECK(dueDate IS NULL OR dueDate GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
