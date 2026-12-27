-- One immutable marker per winning expiry transaction, including a zero-balance debit.
ALTER TABLE puppy_task_entries ADD COLUMN settlement_nonce TEXT;
--> statement-breakpoint
-- A cursor per participant allows a bounded scheduler to resume after interrupted runs.
CREATE TABLE puppy_task_settlement_cursor (
 task_id INTEGER NOT NULL REFERENCES puppy_tasks(id),
 relation_id INTEGER NOT NULL REFERENCES relationships(id),
 accepted_at INTEGER NOT NULL,
 next_end INTEGER,
 PRIMARY KEY(task_id,relation_id),
 FOREIGN KEY(task_id,relation_id) REFERENCES puppy_task_targets(task_id,relation_id)
);
--> statement-breakpoint
CREATE INDEX puppy_task_settlement_due ON puppy_task_settlement_cursor(next_end) WHERE next_end IS NOT NULL;
--> statement-breakpoint
CREATE INDEX puppy_task_entries_failed ON puppy_task_entries(task_id,relation_id,period) WHERE state='failed';
--> statement-breakpoint
-- Look up the account status at the exact task deadline, including after restoration.
CREATE INDEX puppy_admin_audit_user_time ON puppy_admin_audit(target_kind,target_id,created DESC,id DESC);
--> statement-breakpoint
DROP TRIGGER puppy_admin_user_audit;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_user_audit AFTER UPDATE OF suspended,suspension_reason ON users
WHEN NEW.suspended<>OLD.suspended OR NEW.suspension_reason<>OLD.suspension_reason
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES(
 CASE WHEN NEW.suspended=1 THEN 'suspend' ELSE 'restore' END,'user',NEW.uid,
 CASE WHEN NEW.suspended=1 AND OLD.suspended<>NEW.suspended AND NEW.suspended_at IS NOT NULL THEN NEW.suspended_at ELSE CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER) END);
END;
