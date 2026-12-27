-- New relationships formed with the disclosed default are visible to profile viewers.
-- Both participants need the notice; older APKs never send it. Existing choices and
-- pre-upgrade invitations (including missing/private rows) stay private.
ALTER TABLE relationship_proposals ADD COLUMN tree_notice_proposer INTEGER NOT NULL DEFAULT 0 CHECK(tree_notice_proposer IN(0,1));
--> statement-breakpoint
ALTER TABLE relationship_proposals ADD COLUMN tree_notice_receiver INTEGER NOT NULL DEFAULT 0 CHECK(tree_notice_receiver IN(0,1));
--> statement-breakpoint
CREATE TRIGGER relationship_tree_visibility_default AFTER INSERT ON relationships
WHEN NEW.active=1 AND EXISTS(
 SELECT 1 FROM relationship_proposals p
 WHERE p.owner=NEW.owner AND p.dog=NEW.dog AND p.kind='create'
   AND p.base_version=0 AND p.status='accepted' AND p.updated=NEW.updated
   AND p.tree_notice_proposer=1 AND p.tree_notice_receiver=1
)
BEGIN
 INSERT INTO relationship_tree_visibility(relation_id,uid,shown,updated)
 VALUES(NEW.id,NEW.owner,1,NEW.updated),(NEW.id,NEW.dog,1,NEW.updated);
END;
