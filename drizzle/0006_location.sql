-- Each active relationship can hold one temporary, revocable latest position.
CREATE TABLE puppy_live_location(
 relation_id INTEGER PRIMARY KEY REFERENCES relationships(id) ON DELETE CASCADE,
 lease TEXT NOT NULL UNIQUE,
 expires INTEGER NOT NULL,
 latitude REAL, longitude REAL, accuracy REAL, fixed_at INTEGER,
 CHECK(latitude IS NULL OR(latitude>=-90 AND latitude<=90)),
 CHECK(longitude IS NULL OR(longitude>=-180 AND longitude<=180)),
 CHECK(accuracy IS NULL OR accuracy>=0)
);
--> statement-breakpoint
CREATE INDEX location_expires ON puppy_live_location(expires);
--> statement-breakpoint
CREATE TRIGGER location_end_relationship AFTER UPDATE OF active ON relationships
WHEN NEW.active=0
BEGIN
 DELETE FROM puppy_live_location WHERE relation_id=NEW.id;
END;
