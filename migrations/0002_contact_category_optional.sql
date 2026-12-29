-- 用件の種類はフォームから外す。category 列は残し、空でも保存できるようにする。
-- 既存行はそのまま移す。

CREATE TABLE contact_submissions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  affiliation TEXT,
  email TEXT NOT NULL,
  category TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
);

INSERT INTO contact_submissions_new (
  id, created_at, name, affiliation, email, category, message, status
)
SELECT id, created_at, name, affiliation, email, category, message, status
FROM contact_submissions;

DROP TABLE contact_submissions;

ALTER TABLE contact_submissions_new RENAME TO contact_submissions;

CREATE INDEX idx_contact_submissions_created_at
  ON contact_submissions (created_at);

CREATE INDEX idx_contact_submissions_status_id
  ON contact_submissions (status, id);
