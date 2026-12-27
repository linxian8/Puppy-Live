-- Tasks and check-ins in each active relationship. Participation is revocable.
CREATE TABLE puppy_tasks(
 id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(uid),title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL CHECK(kind IN('task','followup')),visibility TEXT NOT NULL CHECK(visibility IN('private','public')),response_mode TEXT NOT NULL CHECK(response_mode IN('confirm','photo')),review_mode TEXT NOT NULL CHECK(review_mode IN('manual','auto')),repeat_mode TEXT NOT NULL CHECK(repeat_mode IN('once','daily','weekdays','weekends')),publish_at INTEGER NOT NULL,start_at INTEGER NOT NULL,end_at INTEGER NOT NULL,reward INTEGER NOT NULL DEFAULT 0 CHECK(reward BETWEEN 0 AND 1000),overdue_coins INTEGER NOT NULL DEFAULT 0 CHECK(overdue_coins BETWEEN 0 AND 1000),followup_title TEXT NOT NULL DEFAULT '',followup_hours INTEGER NOT NULL DEFAULT 24 CHECK(followup_hours BETWEEN 1 AND 168),source_nonce TEXT UNIQUE,created INTEGER NOT NULL,cancelled INTEGER,CHECK(end_at>start_at)
);
--> statement-breakpoint
CREATE INDEX puppy_tasks_owner ON puppy_tasks(owner,publish_at);
--> statement-breakpoint
CREATE TABLE puppy_task_targets(task_id INTEGER NOT NULL REFERENCES puppy_tasks(id),relation_id INTEGER NOT NULL REFERENCES relationships(id),participation INTEGER NOT NULL DEFAULT 0 CHECK(participation IN(-1,0,1)),accepted_at INTEGER,PRIMARY KEY(task_id,relation_id));
--> statement-breakpoint
CREATE INDEX puppy_task_targets_relation ON puppy_task_targets(relation_id,task_id);
--> statement-breakpoint
CREATE TABLE puppy_task_entries(task_id INTEGER NOT NULL REFERENCES puppy_tasks(id),relation_id INTEGER NOT NULL REFERENCES relationships(id),period TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN('submitted','done','failed','skipped','overdue')),submitted_at INTEGER,reviewed_at INTEGER,note TEXT NOT NULL DEFAULT '',photo_key TEXT,photo_mime TEXT,photo_public INTEGER NOT NULL DEFAULT 0 CHECK(photo_public IN(0,1)),photo_revoked INTEGER NOT NULL DEFAULT 0 CHECK(photo_revoked IN(0,1)),PRIMARY KEY(task_id,relation_id,period));
--> statement-breakpoint
CREATE INDEX puppy_task_entries_relation ON puppy_task_entries(relation_id,task_id);
--> statement-breakpoint
CREATE TABLE puppy_task_skips(task_id INTEGER NOT NULL REFERENCES puppy_tasks(id),period TEXT NOT NULL,PRIMARY KEY(task_id,period));
--> statement-breakpoint
CREATE TRIGGER puppy_task_end_revoke AFTER UPDATE OF active ON relationships WHEN OLD.active=1 AND NEW.active=0 BEGIN
 UPDATE puppy_task_targets SET participation=-1 WHERE relation_id=NEW.id AND participation IN(0,1);
 UPDATE puppy_task_entries SET photo_public=0,photo_revoked=1 WHERE relation_id=NEW.id AND photo_key IS NOT NULL;
END;
