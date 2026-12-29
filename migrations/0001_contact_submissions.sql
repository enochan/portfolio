-- 問い合わせの保存。status の既定値は new。
-- 朝の読み出しは status と id で絞り込む。
-- created_at には索引を張る。

CREATE TABLE contact_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  affiliation TEXT,
  email TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
);

CREATE INDEX idx_contact_submissions_created_at
  ON contact_submissions (created_at);

CREATE INDEX idx_contact_submissions_status_id
  ON contact_submissions (status, id);

-- 送信回数の制限。IP そのものは保存せず、ハッシュだけを持つ。
CREATE TABLE contact_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL
);
