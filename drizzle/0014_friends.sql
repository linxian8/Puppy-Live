-- Independent mutual friendship, unlike unilateral follows.
CREATE TABLE friendships(
 lo INTEGER NOT NULL REFERENCES users(uid),hi INTEGER NOT NULL REFERENCES users(uid),
 requester INTEGER NOT NULL REFERENCES users(uid),
 status TEXT NOT NULL CHECK(status IN('pending','accepted')),
 created INTEGER NOT NULL,updated INTEGER NOT NULL,
 PRIMARY KEY(lo,hi),CHECK(lo<hi),CHECK(requester IN(lo,hi))
);
--> statement-breakpoint
CREATE INDEX friendships_hi ON friendships(hi,status);
--> statement-breakpoint
-- Preserve friendships established under the previous mutual-follow rule.
INSERT OR IGNORE INTO friendships(lo,hi,requester,status,created,updated)
SELECT a.src,a.dst,a.src,'accepted',min(a.created,b.created),max(a.created,b.created)
FROM follows a JOIN follows b ON a.src=b.dst AND a.dst=b.src
WHERE a.src<a.dst AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=a.src AND dst=a.dst) OR (src=a.dst AND dst=a.src));
--> statement-breakpoint
-- Active relationships already mutually agreed remain intact, even after an unfollow.
INSERT OR IGNORE INTO friendships(lo,hi,requester,status,created,updated)
SELECT min(owner,dog),max(owner,dog),owner,'accepted',created,updated FROM relationships r
WHERE active=1 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=r.owner AND dst=r.dog) OR (src=r.dog AND dst=r.owner));
--> statement-breakpoint
DROP TRIGGER relationship_unfollow_cleanup;
--> statement-breakpoint
CREATE TRIGGER friendship_block_guard BEFORE INSERT ON friendships
WHEN EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.lo AND dst=NEW.hi) OR (src=NEW.hi AND dst=NEW.lo))
BEGIN SELECT RAISE(ABORT,'FRIEND_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER friendship_delete_cleanup AFTER DELETE ON friendships
BEGIN
 UPDATE relationships SET active=0,version=version+1,updated=CAST(strftime('%s','now') AS INTEGER)*1000,ended=CAST(strftime('%s','now') AS INTEGER)*1000
 WHERE active=1 AND min(owner,dog)=OLD.lo AND max(owner,dog)=OLD.hi;
 UPDATE relationship_proposals SET status='cancelled',updated=CAST(strftime('%s','now') AS INTEGER)*1000
 WHERE status='pending' AND min(owner,dog)=OLD.lo AND max(owner,dog)=OLD.hi;
END;
--> statement-breakpoint
CREATE TRIGGER friendship_block_cleanup AFTER INSERT ON blocks
BEGIN DELETE FROM friendships WHERE lo=min(NEW.src,NEW.dst) AND hi=max(NEW.src,NEW.dst); END;
