-- Directional, mutually confirmed relationship agreements; defaults allow future relationships.
CREATE TABLE relationships(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner INTEGER NOT NULL REFERENCES users(uid), dog INTEGER NOT NULL REFERENCES users(uid),
 owner_no_owner INTEGER NOT NULL DEFAULT 0 CHECK(owner_no_owner IN(0,1)),
 owner_no_dog INTEGER NOT NULL DEFAULT 0 CHECK(owner_no_dog IN(0,1)),
 dog_no_owner INTEGER NOT NULL DEFAULT 0 CHECK(dog_no_owner IN(0,1)),
 dog_no_dog INTEGER NOT NULL DEFAULT 0 CHECK(dog_no_dog IN(0,1)),
 version INTEGER NOT NULL, active INTEGER NOT NULL CHECK(active IN(0,1)),
 created INTEGER NOT NULL, updated INTEGER NOT NULL, ended INTEGER,
 CHECK(owner<>dog), UNIQUE(owner,dog)
);
--> statement-breakpoint
CREATE INDEX relationships_owner ON relationships(owner,active);
--> statement-breakpoint
CREATE INDEX relationships_dog ON relationships(dog,active);
--> statement-breakpoint
CREATE TABLE relationship_proposals(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner INTEGER NOT NULL REFERENCES users(uid), dog INTEGER NOT NULL REFERENCES users(uid),
 proposer INTEGER NOT NULL REFERENCES users(uid), version INTEGER NOT NULL DEFAULT 1,
 base_version INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL CHECK(kind IN('create','revise','restore')),
 owner_no_owner INTEGER NOT NULL DEFAULT 0 CHECK(owner_no_owner IN(0,1)),
 owner_no_dog INTEGER NOT NULL DEFAULT 0 CHECK(owner_no_dog IN(0,1)),
 dog_no_owner INTEGER NOT NULL DEFAULT 0 CHECK(dog_no_owner IN(0,1)),
 dog_no_dog INTEGER NOT NULL DEFAULT 0 CHECK(dog_no_dog IN(0,1)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','accepted','rejected','withdrawn','cancelled')),
 actor INTEGER NOT NULL REFERENCES users(uid), created INTEGER NOT NULL, updated INTEGER NOT NULL,
 CHECK(owner<>dog), CHECK(proposer IN(owner,dog)), CHECK(actor IN(owner,dog))
);
--> statement-breakpoint
CREATE UNIQUE INDEX proposal_pending_direction ON relationship_proposals(owner,dog) WHERE status='pending';
--> statement-breakpoint
CREATE INDEX proposal_participants ON relationship_proposals(owner,dog,status);
--> statement-breakpoint
CREATE TABLE relationship_message(
 message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
 proposal_id INTEGER NOT NULL REFERENCES relationship_proposals(id),
 revision INTEGER NOT NULL, event TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE relationship_history(
 proposal_id INTEGER NOT NULL REFERENCES relationship_proposals(id), revision INTEGER NOT NULL,
 proposer INTEGER NOT NULL, owner_no_owner INTEGER NOT NULL, owner_no_dog INTEGER NOT NULL,
 dog_no_owner INTEGER NOT NULL, dog_no_dog INTEGER NOT NULL, created INTEGER NOT NULL,
 PRIMARY KEY(proposal_id,revision)
);
--> statement-breakpoint
CREATE TRIGGER relationship_submit_guard BEFORE INSERT ON relationship_proposals
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM follows a JOIN follows b ON a.src=b.dst AND a.dst=b.src WHERE a.src=NEW.owner AND a.dst=NEW.dog) OR EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.owner AND dst=NEW.dog) OR (src=NEW.dog AND dst=NEW.owner)) THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN NEW.kind='create' AND EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog) OR NEW.kind='revise' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=1 AND version=NEW.base_version) OR NEW.kind='restore' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=0 AND version=NEW.base_version) THEN RAISE(ABORT,'REL_CHANGED') END;
 SELECT CASE WHEN NEW.kind<>'revise' AND EXISTS(SELECT 1 FROM relationships r WHERE r.active=1 AND ((r.owner=NEW.owner AND r.owner_no_dog=1) OR (r.dog=NEW.owner AND r.dog_no_dog=1) OR (r.owner=NEW.dog AND r.owner_no_owner=1) OR (r.dog=NEW.dog AND r.dog_no_owner=1))) THEN RAISE(ABORT,'REL_CONFLICT') END;
END;
--> statement-breakpoint
CREATE TRIGGER relationship_submit_message AFTER INSERT ON relationship_proposals
BEGIN
 INSERT INTO relationship_history VALUES(NEW.id,NEW.version,NEW.proposer,NEW.owner_no_owner,NEW.owner_no_dog,NEW.dog_no_owner,NEW.dog_no_dog,NEW.updated);
 INSERT INTO messages(src,dst,body,nonce,created) VALUES(NEW.actor,CASE WHEN NEW.actor=NEW.owner THEN NEW.dog ELSE NEW.owner END,CASE NEW.kind WHEN 'revise' THEN '关系协议修改邀请' WHEN 'restore' THEN '恢复关系邀请' ELSE '建立关系邀请' END,lower(hex(randomblob(16))),NEW.updated);
 INSERT INTO relationship_message VALUES(last_insert_rowid(),NEW.id,NEW.version,'proposed');
END;
--> statement-breakpoint
CREATE TRIGGER relationship_accept_guard BEFORE UPDATE OF status ON relationship_proposals
WHEN NEW.status='accepted' AND OLD.status='pending'
BEGIN
 SELECT CASE WHEN NEW.actor=NEW.proposer OR NOT EXISTS(SELECT 1 FROM follows a JOIN follows b ON a.src=b.dst AND a.dst=b.src WHERE a.src=NEW.owner AND a.dst=NEW.dog) OR EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.owner AND dst=NEW.dog) OR (src=NEW.dog AND dst=NEW.owner)) THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN NEW.kind='create' AND EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog) OR NEW.kind='revise' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=1 AND version=NEW.base_version) OR NEW.kind='restore' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=0 AND version=NEW.base_version) THEN RAISE(ABORT,'REL_CHANGED') END;
 -- Existing mutually agreed relationship preference is a constraint on *new* relations only.
 SELECT CASE WHEN NEW.kind<>'revise' AND EXISTS(SELECT 1 FROM relationships r WHERE r.active=1 AND ((r.owner=NEW.owner AND r.owner_no_dog=1) OR (r.dog=NEW.owner AND r.dog_no_dog=1) OR (r.owner=NEW.dog AND r.owner_no_owner=1) OR (r.dog=NEW.dog AND r.dog_no_owner=1))) THEN RAISE(ABORT,'REL_CONFLICT') END;
END;
--> statement-breakpoint
CREATE TRIGGER relationship_accept_apply AFTER UPDATE OF status ON relationship_proposals
WHEN NEW.status='accepted' AND OLD.status='pending'
BEGIN
 INSERT INTO relationships(owner,dog,owner_no_owner,owner_no_dog,dog_no_owner,dog_no_dog,version,active,created,updated,ended)
 VALUES(NEW.owner,NEW.dog,NEW.owner_no_owner,NEW.owner_no_dog,NEW.dog_no_owner,NEW.dog_no_dog,NEW.base_version+1,1,NEW.updated,NEW.updated,NULL)
 ON CONFLICT(owner,dog) DO UPDATE SET owner_no_owner=excluded.owner_no_owner,owner_no_dog=excluded.owner_no_dog,dog_no_owner=excluded.dog_no_owner,dog_no_dog=excluded.dog_no_dog,version=excluded.version,active=1,updated=excluded.updated,ended=NULL;
END;
--> statement-breakpoint
CREATE TRIGGER relationship_update_message AFTER UPDATE ON relationship_proposals
WHEN NEW.version<>OLD.version OR (NEW.status<>OLD.status AND NEW.status IN('accepted','rejected','withdrawn'))
BEGIN
 INSERT OR IGNORE INTO relationship_history VALUES(NEW.id,NEW.version,NEW.proposer,NEW.owner_no_owner,NEW.owner_no_dog,NEW.dog_no_owner,NEW.dog_no_dog,NEW.updated);
 INSERT INTO messages(src,dst,body,nonce,created) VALUES(NEW.actor,CASE WHEN NEW.actor=NEW.owner THEN NEW.dog ELSE NEW.owner END,CASE NEW.status WHEN 'accepted' THEN '关系协议已确认' WHEN 'rejected' THEN '关系邀请已拒绝' WHEN 'withdrawn' THEN '关系邀请已撤回' ELSE '关系协议已修改' END,lower(hex(randomblob(16))),NEW.updated);
 INSERT INTO relationship_message VALUES(last_insert_rowid(),NEW.id,NEW.version,CASE WHEN NEW.status='pending' THEN 'revised' ELSE NEW.status END);
END;
--> statement-breakpoint
CREATE TRIGGER relationship_end_pending AFTER UPDATE OF active ON relationships WHEN NEW.active=0 AND OLD.active=1
BEGIN
 UPDATE relationship_proposals SET status='cancelled',updated=NEW.updated WHERE owner=NEW.owner AND dog=NEW.dog AND status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER relationship_block_cleanup AFTER INSERT ON blocks
BEGIN
 UPDATE relationships SET active=0,version=version+1,updated=CAST(strftime('%s','now') AS INTEGER)*1000,ended=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE active=1 AND ((owner=NEW.src AND dog=NEW.dst) OR (owner=NEW.dst AND dog=NEW.src));
 UPDATE relationship_proposals SET status='cancelled',updated=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE status='pending' AND ((owner=NEW.src AND dog=NEW.dst) OR (owner=NEW.dst AND dog=NEW.src));
END;
--> statement-breakpoint
CREATE TRIGGER relationship_unfollow_cleanup AFTER DELETE ON follows
BEGIN
 UPDATE relationship_proposals SET status='cancelled',updated=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE status='pending' AND ((owner=OLD.src AND dog=OLD.dst) OR (owner=OLD.dst AND dog=OLD.src));
END;
