-- Private per-recipient delivery queue; store references only, never message content.
CREATE TABLE puppy_notification_events(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 recipient INTEGER NOT NULL REFERENCES users(uid),
 actor INTEGER NOT NULL REFERENCES users(uid),
 kind TEXT NOT NULL CHECK(kind IN('dm','group','friend_request','friend_accept','task_published','task_submission','task_result')),
 ref INTEGER NOT NULL,
 relation_id INTEGER NOT NULL DEFAULT 0,
 detail TEXT NOT NULL DEFAULT '',
 created INTEGER NOT NULL,
 UNIQUE(recipient,kind,ref,detail)
);
--> statement-breakpoint
CREATE INDEX puppy_notification_recipient_cursor ON puppy_notification_events(recipient,id);
--> statement-breakpoint
CREATE INDEX puppy_notification_recipient_age ON puppy_notification_events(recipient,created);
--> statement-breakpoint
CREATE TABLE puppy_notification_config(started INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO puppy_notification_config VALUES(CAST(strftime('%s','now') AS INTEGER)*1000);
--> statement-breakpoint
CREATE TRIGGER puppy_notify_dm AFTER INSERT ON messages BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,created)
 SELECT NEW.dst,NEW.src,'dm',NEW.id,NEW.created
 WHERE NEW.dst<>NEW.src
 AND EXISTS(SELECT 1 FROM users u WHERE u.uid=NEW.dst AND u.alerts=1)
 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.src AND dst=NEW.dst) OR (src=NEW.dst AND dst=NEW.src))
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=NEW.dst AND dst=NEW.src)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_group AFTER INSERT ON puppy_group_messages BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,created)
 SELECT g.uid,NEW.src,'group',NEW.id,NEW.created
 FROM puppy_group_members g JOIN users u ON u.uid=g.uid
 WHERE g.owner=NEW.owner AND g.uid<>NEW.src AND g.active=1 AND g.muted=0 AND NEW.id>g.joined_after AND u.alerts=1
 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.src AND dst=g.uid) OR (src=g.uid AND dst=NEW.src))
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=g.uid AND dst=NEW.src)
 AND (g.uid=g.owner OR EXISTS(SELECT 1 FROM relationships r WHERE r.owner=g.owner AND r.dog=g.uid AND r.active=1))
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_friend_request AFTER INSERT ON friendships WHEN NEW.status='pending' BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,detail,created)
 SELECT u.uid,NEW.requester,'friend_request',NEW.requester,CAST(NEW.created AS TEXT),NEW.updated
 FROM users u WHERE u.uid=CASE WHEN NEW.requester=NEW.lo THEN NEW.hi ELSE NEW.lo END AND u.alerts=1
 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=u.uid AND dst=NEW.requester) OR (src=NEW.requester AND dst=u.uid))
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=u.uid AND dst=NEW.requester)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_friend_accept AFTER UPDATE OF status ON friendships WHEN OLD.status='pending' AND NEW.status='accepted' BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,detail,created)
 SELECT u.uid,CASE WHEN NEW.requester=NEW.lo THEN NEW.hi ELSE NEW.lo END,'friend_accept',CASE WHEN NEW.requester=NEW.lo THEN NEW.hi ELSE NEW.lo END,CAST(NEW.created AS TEXT),NEW.updated
 FROM users u WHERE u.uid=NEW.requester AND u.alerts=1
 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.lo AND dst=NEW.hi) OR (src=NEW.hi AND dst=NEW.lo))
 AND NOT EXISTS(SELECT 1 FROM mute m WHERE m.src=NEW.requester AND m.dst=CASE WHEN NEW.requester=NEW.lo THEN NEW.hi ELSE NEW.lo END)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_task_entry_new AFTER INSERT ON puppy_task_entries
WHEN NEW.state IN('submitted','done') AND NEW.submitted_at IS NOT NULL BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,relation_id,detail,created)
 SELECT r.owner,r.dog,'task_submission',NEW.task_id,r.id,NEW.period||':'||NEW.submitted_at,NEW.submitted_at
 FROM relationships r JOIN users u ON u.uid=r.owner
 WHERE r.id=NEW.relation_id AND r.active=1 AND u.alerts=1
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=r.owner AND dst=r.dog)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_task_entry_submit AFTER UPDATE OF state,submitted_at ON puppy_task_entries
WHEN NEW.state IN('submitted','done') AND NEW.submitted_at IS NOT NULL AND NEW.submitted_at IS NOT OLD.submitted_at BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,relation_id,detail,created)
 SELECT r.owner,r.dog,'task_submission',NEW.task_id,r.id,NEW.period||':'||NEW.submitted_at,NEW.submitted_at
 FROM relationships r JOIN users u ON u.uid=r.owner
 WHERE r.id=NEW.relation_id AND r.active=1 AND u.alerts=1
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=r.owner AND dst=r.dog)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_task_entry_review AFTER UPDATE OF state ON puppy_task_entries
WHEN OLD.state='submitted' AND NEW.state IN('done','failed') AND NEW.reviewed_at IS NOT NULL BEGIN
 INSERT INTO puppy_notification_events(recipient,actor,kind,ref,relation_id,detail,created)
 SELECT r.dog,r.owner,'task_result',NEW.task_id,r.id,NEW.period||':'||NEW.reviewed_at,NEW.reviewed_at
 FROM relationships r JOIN users u ON u.uid=r.dog
 WHERE r.id=NEW.relation_id AND r.active=1 AND u.alerts=1
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=r.dog AND dst=r.owner)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING;
END;
--> statement-breakpoint
CREATE TABLE puppy_notification_user_state(
 uid INTEGER PRIMARY KEY REFERENCES users(uid),
 enabled_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER puppy_notify_alert_disabled AFTER UPDATE OF alerts ON users WHEN OLD.alerts=1 AND NEW.alerts=0 BEGIN
 DELETE FROM puppy_notification_events WHERE recipient=NEW.uid;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_alert_enabled AFTER UPDATE OF alerts ON users WHEN OLD.alerts=0 AND NEW.alerts=1 BEGIN
 INSERT INTO puppy_notification_user_state VALUES(NEW.uid,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
 ON CONFLICT(uid) DO UPDATE SET enabled_at=excluded.enabled_at;
END;
--> statement-breakpoint
CREATE TABLE puppy_notification_peer_state(
 recipient INTEGER NOT NULL REFERENCES users(uid),
 actor INTEGER NOT NULL REFERENCES users(uid),
 enabled_at INTEGER NOT NULL,
 PRIMARY KEY(recipient,actor)
);
--> statement-breakpoint
CREATE TRIGGER puppy_notify_mute AFTER INSERT ON mute BEGIN
 DELETE FROM puppy_notification_events WHERE recipient=NEW.src AND actor=NEW.dst;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_unmute AFTER DELETE ON mute BEGIN
 INSERT INTO puppy_notification_peer_state VALUES(OLD.src,OLD.dst,CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
 ON CONFLICT(recipient,actor) DO UPDATE SET enabled_at=excluded.enabled_at;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_block AFTER INSERT ON blocks BEGIN
 DELETE FROM puppy_notification_events WHERE (recipient=NEW.src AND actor=NEW.dst) OR (recipient=NEW.dst AND actor=NEW.src);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_notify_group_mute AFTER UPDATE OF muted ON puppy_group_members
WHEN OLD.muted=0 AND NEW.muted=1 BEGIN
 DELETE FROM puppy_notification_events WHERE recipient=NEW.uid AND kind='group'
 AND ref IN(SELECT id FROM puppy_group_messages WHERE owner=NEW.owner);
END;
