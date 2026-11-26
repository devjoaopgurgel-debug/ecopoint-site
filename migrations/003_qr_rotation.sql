ALTER TABLE machine_sessions ADD COLUMN qr_hash text;
CREATE INDEX deposit_user_pages ON deposits(user_id,created_at DESC,id DESC);
CREATE INDEX point_entry_user_pages ON point_entries(user_id,created_at DESC,id DESC);
CREATE INDEX audit_log_date_pages ON audit_log(created_at DESC,id DESC);
