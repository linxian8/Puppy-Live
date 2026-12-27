-- One default group per owner. Membership follows the directed relationship;
-- a voluntary departure is retained independently of the relationship.
CREATE TABLE puppy_group_messages(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner INTEGER NOT NULL REFERENCES users(uid),
 src INTEGER NOT NULL REFERENCES users(uid),
 body TEXT NOT NULL,
 img TEXT,
 nonce TEXT NOT NULL,
 created INTEGER NOT NULL,
 UNIQUE(src,nonce)
);
--> statement-breakpoint
CREATE INDEX puppy_group_message_order ON puppy_group_messages(owner,id);
--> statement-breakpoint
CREATE UNIQUE INDEX puppy_group_image ON puppy_group_messages(img) WHERE img IS NOT NULL;
--> statement-breakpoint
CREATE TABLE puppy_group_members(
 owner INTEGER NOT NULL REFERENCES users(uid),
 uid INTEGER NOT NULL REFERENCES users(uid),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 left_group INTEGER NOT NULL DEFAULT 0 CHECK(left_group IN(0,1)),
 joined_after INTEGER NOT NULL DEFAULT 0,
 read_after INTEGER NOT NULL DEFAULT 0,
 muted INTEGER NOT NULL DEFAULT 0 CHECK(muted IN(0,1)),
 joined INTEGER NOT NULL,
 PRIMARY KEY(owner,uid)
);
--> statement-breakpoint
CREATE INDEX puppy_group_members_uid ON puppy_group_members(uid,active);
--> statement-breakpoint
INSERT INTO puppy_group_members(owner,uid,joined)
 SELECT owner,owner,MIN(created) FROM relationships WHERE active=1 GROUP BY owner;
--> statement-breakpoint
INSERT INTO puppy_group_members(owner,uid,joined)
 SELECT owner,dog,created FROM relationships WHERE active=1;
--> statement-breakpoint
CREATE TRIGGER puppy_group_on_new_relation AFTER INSERT ON relationships WHEN NEW.active=1 BEGIN
 INSERT INTO puppy_group_members(owner,uid,joined,joined_after,read_after)
 VALUES(NEW.owner,NEW.owner,NEW.updated,0,0) ON CONFLICT(owner,uid) DO NOTHING;
 INSERT INTO puppy_group_members(owner,uid,joined,joined_after,read_after)
 VALUES(NEW.owner,NEW.dog,NEW.updated,COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=NEW.owner),0),COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=NEW.owner),0))
 ON CONFLICT(owner,uid) DO UPDATE SET active=1,joined=excluded.joined,joined_after=excluded.joined_after,read_after=excluded.read_after;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_group_on_relation_restore AFTER UPDATE OF active ON relationships WHEN OLD.active=0 AND NEW.active=1 BEGIN
 INSERT INTO puppy_group_members(owner,uid,joined,joined_after,read_after)
 VALUES(NEW.owner,NEW.owner,NEW.updated,0,0) ON CONFLICT(owner,uid) DO NOTHING;
 INSERT INTO puppy_group_members(owner,uid,joined,joined_after,read_after)
 VALUES(NEW.owner,NEW.dog,NEW.updated,COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=NEW.owner),0),COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=NEW.owner),0))
 ON CONFLICT(owner,uid) DO UPDATE SET active=CASE WHEN left_group=1 THEN 0 ELSE 1 END,joined=excluded.joined,joined_after=excluded.joined_after,read_after=excluded.read_after;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_group_on_relation_end AFTER UPDATE OF active ON relationships WHEN OLD.active=1 AND NEW.active=0 BEGIN
 UPDATE puppy_group_members SET active=0 WHERE owner=NEW.owner AND uid=NEW.dog;
END;
