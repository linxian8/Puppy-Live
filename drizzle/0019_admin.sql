-- Add reversible moderation without deleting user data or exposing private feedback.
ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0 CHECK(suspended IN(0,1));
--> statement-breakpoint
ALTER TABLE users ADD COLUMN suspension_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN suspended_at INTEGER;
--> statement-breakpoint
ALTER TABLE posts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN(0,1));
--> statement-breakpoint
ALTER TABLE posts ADD COLUMN moderation_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE posts ADD COLUMN moderated_at INTEGER;
--> statement-breakpoint
ALTER TABLE reports ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','resolved','dismissed'));
--> statement-breakpoint
ALTER TABLE reports ADD COLUMN note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE reports ADD COLUMN processed_at INTEGER;
--> statement-breakpoint
CREATE TABLE puppy_admin_sessions(
 token_hash TEXT PRIMARY KEY, key_tag TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX puppy_admin_sessions_expires ON puppy_admin_sessions(expires);
--> statement-breakpoint
CREATE TABLE puppy_feedback(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 uid INTEGER NOT NULL REFERENCES users(uid),
 body TEXT NOT NULL, created INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','resolved','dismissed')),
 note TEXT NOT NULL DEFAULT '',processed_at INTEGER
);
--> statement-breakpoint
CREATE INDEX puppy_feedback_status ON puppy_feedback(status,created DESC);
--> statement-breakpoint
CREATE TABLE puppy_announcements(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL, body TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 0 CHECK(active IN(0,1)),
 type TEXT NOT NULL DEFAULT 'general' CHECK(type IN('general','update')),
 popup INTEGER NOT NULL DEFAULT 1 CHECK(popup IN(0,1)),
 min_version INTEGER CHECK(min_version IS NULL OR min_version BETWEEN 1 AND 2147483647),
 max_version INTEGER CHECK(max_version IS NULL OR max_version BETWEEN 1 AND 2147483647),
 created INTEGER NOT NULL,updated INTEGER NOT NULL,
 CHECK(min_version IS NULL OR max_version IS NULL OR min_version<=max_version)
);
--> statement-breakpoint
CREATE INDEX puppy_announcements_active ON puppy_announcements(active,updated DESC);
--> statement-breakpoint
CREATE TABLE puppy_admin_audit(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 action TEXT NOT NULL,target_kind TEXT NOT NULL,target_id INTEGER NOT NULL,created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX puppy_admin_audit_created ON puppy_admin_audit(created DESC);
--> statement-breakpoint
CREATE INDEX posts_hidden_updated ON posts(hidden,updated DESC);
--> statement-breakpoint
CREATE INDEX reports_status ON reports(status,created DESC);
--> statement-breakpoint
-- Suspending an account invalidates existing ordinary sessions immediately.
CREATE TRIGGER puppy_admin_suspend_sessions AFTER UPDATE OF suspended ON users
WHEN NEW.suspended=1 AND OLD.suspended<>NEW.suspended
BEGIN
 DELETE FROM sessions WHERE uid=NEW.uid;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_user_audit AFTER UPDATE OF suspended,suspension_reason ON users
WHEN NEW.suspended<>OLD.suspended OR NEW.suspension_reason<>OLD.suspension_reason
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES(
 CASE WHEN NEW.suspended=1 THEN 'suspend' ELSE 'restore' END,'user',NEW.uid,CAST(strftime('%s','now') AS INTEGER)*1000);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_post_audit AFTER UPDATE OF hidden,moderation_reason,pinned,featured ON posts
WHEN NEW.hidden<>OLD.hidden OR NEW.moderation_reason<>OLD.moderation_reason OR NEW.pinned<>OLD.pinned OR NEW.featured<>OLD.featured
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES(
 CASE WHEN NEW.hidden<>OLD.hidden THEN CASE WHEN NEW.hidden=1 THEN 'hide' ELSE 'restore' END ELSE 'moderate' END,'post',NEW.id,CAST(strftime('%s','now') AS INTEGER)*1000);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_report_audit AFTER UPDATE OF status,note ON reports
WHEN NEW.status<>OLD.status OR NEW.note<>OLD.note
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES(NEW.status,'report',NEW.id,CAST(strftime('%s','now') AS INTEGER)*1000);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_feedback_audit AFTER UPDATE OF status,note ON puppy_feedback
WHEN NEW.status<>OLD.status OR NEW.note<>OLD.note
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES(NEW.status,'feedback',NEW.id,CAST(strftime('%s','now') AS INTEGER)*1000);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_announcement_create_audit AFTER INSERT ON puppy_announcements
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES('create','announcement',NEW.id,NEW.created);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_admin_announcement_update_audit AFTER UPDATE ON puppy_announcements
WHEN NEW.title<>OLD.title OR NEW.body<>OLD.body OR NEW.active<>OLD.active OR NEW.type<>OLD.type OR NEW.popup<>OLD.popup OR NEW.min_version IS NOT OLD.min_version OR NEW.max_version IS NOT OLD.max_version
BEGIN
 INSERT INTO puppy_admin_audit(action,target_kind,target_id,created) VALUES(CASE WHEN NEW.active<>OLD.active THEN CASE WHEN NEW.active=1 THEN 'publish' ELSE 'unpublish' END ELSE 'edit' END,'announcement',NEW.id,NEW.updated);
END;
