-- New assignments require a one-time, revocable agreement. Existing assignments retain their original rules.
ALTER TABLE puppy_tasks ADD COLUMN rule_version INTEGER NOT NULL DEFAULT 1 CHECK(rule_version IN(1,2));
--> statement-breakpoint
ALTER TABLE puppy_task_entries ADD COLUMN skipped_at INTEGER;
--> statement-breakpoint
CREATE TABLE puppy_task_permissions(relation_id INTEGER PRIMARY KEY REFERENCES relationships(id),enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TRIGGER puppy_task_permission_end AFTER UPDATE OF active ON relationships WHEN OLD.active=1 AND NEW.active=0 BEGIN
 DELETE FROM puppy_task_permissions WHERE relation_id=NEW.id;
END;
--> statement-breakpoint
CREATE INDEX puppy_task_entries_skip_month ON puppy_task_entries(skipped_at) WHERE skipped_at IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER puppy_task_skip_limit_insert BEFORE INSERT ON puppy_task_entries WHEN NEW.state='skipped' AND NEW.skipped_at IS NOT NULL BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM puppy_task_entries e JOIN relationships r ON r.id=e.relation_id WHERE r.dog=(SELECT dog FROM relationships WHERE id=NEW.relation_id) AND e.skipped_at IS NOT NULL AND strftime('%Y-%m',(e.skipped_at+28800000)/1000,'unixepoch')=strftime('%Y-%m',(NEW.skipped_at+28800000)/1000,'unixepoch'))>=3 THEN RAISE(ABORT,'task_skip_limit') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_task_skip_limit_update BEFORE UPDATE OF state,skipped_at ON puppy_task_entries WHEN NEW.state='skipped' AND NEW.skipped_at IS NOT NULL AND OLD.skipped_at IS NULL BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM puppy_task_entries e JOIN relationships r ON r.id=e.relation_id WHERE r.dog=(SELECT dog FROM relationships WHERE id=NEW.relation_id) AND e.skipped_at IS NOT NULL AND strftime('%Y-%m',(e.skipped_at+28800000)/1000,'unixepoch')=strftime('%Y-%m',(NEW.skipped_at+28800000)/1000,'unixepoch'))>=3 THEN RAISE(ABORT,'task_skip_limit') END;
END;
