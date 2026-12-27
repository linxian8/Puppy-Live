-- Immutable, participant-only end receipts. No receipt or notification is created by blocking;
-- existing block/friendship cleanup and authorization triggers remain effective.
CREATE TABLE puppy_relationship_end_events(
 relation_id INTEGER NOT NULL REFERENCES relationships(id),
 version INTEGER NOT NULL,
 actor INTEGER NOT NULL REFERENCES users(uid),
 ending TEXT NOT NULL CHECK(ending IN('direct','friendship')),
 created INTEGER NOT NULL,
 message_id INTEGER UNIQUE REFERENCES messages(id),
 PRIMARY KEY(relation_id,version)
);
--> statement-breakpoint
CREATE TRIGGER puppy_relationship_end_guard BEFORE INSERT ON puppy_relationship_end_events BEGIN
 SELECT CASE WHEN NEW.message_id IS NOT NULL OR NOT EXISTS(
  SELECT 1 FROM relationships r WHERE r.id=NEW.relation_id AND r.active=1
  AND NEW.version=r.version+1 AND NEW.actor IN(r.owner,r.dog)
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))
 ) THEN RAISE(ABORT,'REL_CHANGED') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_relationship_end_receipt AFTER INSERT ON puppy_relationship_end_events BEGIN
 INSERT INTO messages(src,dst,body,nonce,created)
 SELECT NEW.actor,CASE WHEN NEW.actor=r.owner THEN r.dog ELSE r.owner END,
 'Puppy 关系已解除',lower(hex(randomblob(16))),NEW.created FROM relationships r WHERE r.id=NEW.relation_id;
 UPDATE puppy_relationship_end_events SET message_id=last_insert_rowid()
 WHERE relation_id=NEW.relation_id AND version=NEW.version;
 -- Same atomic statement as the private chat receipt; all previous active=0 cleanup triggers fire.
 UPDATE relationships SET active=0,version=NEW.version,ended=NEW.created,updated=NEW.created WHERE id=NEW.relation_id AND active=1;
END;
