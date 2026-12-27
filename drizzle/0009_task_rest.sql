-- Keep pause intervals separate from assignments. A rest never deletes tasks.
CREATE TABLE puppy_task_rest(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 dog INTEGER NOT NULL REFERENCES users(uid),
 started_at INTEGER NOT NULL,
 ended_at INTEGER,
 emergency INTEGER NOT NULL DEFAULT 0 CHECK(emergency IN(0,1)),
 CHECK(ended_at IS NULL OR ended_at>=started_at)
);
--> statement-breakpoint
CREATE UNIQUE INDEX puppy_task_rest_active ON puppy_task_rest(dog) WHERE ended_at IS NULL;
--> statement-breakpoint
CREATE INDEX puppy_task_rest_history ON puppy_task_rest(dog,started_at,ended_at);
--> statement-breakpoint
CREATE TRIGGER puppy_task_rest_limit BEFORE INSERT ON puppy_task_rest WHEN NEW.emergency=0 BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM puppy_task_rest WHERE dog=NEW.dog AND emergency=0 AND strftime('%Y-%m',(started_at+28800000)/1000,'unixepoch')=strftime('%Y-%m',(NEW.started_at+28800000)/1000,'unixepoch'))>=3 THEN RAISE(ABORT,'task_rest_limit') END;
END;
--> statement-breakpoint
ALTER TABLE puppy_task_entries ADD COLUMN rest_skipped INTEGER NOT NULL DEFAULT 0 CHECK(rest_skipped IN(0,1));
