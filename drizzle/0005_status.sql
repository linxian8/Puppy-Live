-- A puppy publishes status only to an explicitly selected, active relationship.
CREATE TABLE puppy_relation_status (
 relationship_id INTEGER PRIMARY KEY REFERENCES relationships(id) ON DELETE CASCADE,
 tags TEXT NOT NULL CHECK(length(tags)<=2048),
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
-- Ending or blocking someone revokes access and removes their copy immediately.
CREATE TRIGGER puppy_relation_status_end AFTER UPDATE OF active ON relationships
WHEN OLD.active=1 AND NEW.active=0
BEGIN
 DELETE FROM puppy_relation_status WHERE relationship_id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_relation_status_insert_guard BEFORE INSERT ON puppy_relation_status
WHEN NOT EXISTS(SELECT 1 FROM relationships r WHERE r.id=NEW.relationship_id AND r.active=1
 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=r.owner AND dst=r.dog) OR (src=r.dog AND dst=r.owner)))
BEGIN
 SELECT RAISE(ABORT,'REL_CHANGED');
END;
