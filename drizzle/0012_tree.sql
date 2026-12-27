-- Per-person approval of displaying a current relationship on personal profiles.
-- Existing and restored relationships start private.
CREATE TABLE relationship_tree_visibility(
 relation_id INTEGER NOT NULL REFERENCES relationships(id) ON DELETE CASCADE,
 uid INTEGER NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 shown INTEGER NOT NULL CHECK(shown IN(0,1)),
 updated INTEGER NOT NULL,
 PRIMARY KEY(relation_id,uid)
);
--> statement-breakpoint
CREATE TRIGGER relationship_tree_visibility_guard BEFORE INSERT ON relationship_tree_visibility
WHEN NOT EXISTS(SELECT 1 FROM relationships r WHERE r.id=NEW.relation_id AND r.active=1 AND (r.owner=NEW.uid OR r.dog=NEW.uid))
BEGIN
 SELECT RAISE(ABORT,'TREE_INACTIVE');
END;
--> statement-breakpoint
CREATE TRIGGER relationship_tree_visibility_cleanup AFTER UPDATE OF active ON relationships
WHEN OLD.active=1 AND NEW.active=0
BEGIN
 DELETE FROM relationship_tree_visibility WHERE relation_id=NEW.id;
END;
