-- Existing temporary sessions remain temporary. Only an explicit new grant is durable.
ALTER TABLE puppy_live_location ADD COLUMN persistent INTEGER NOT NULL DEFAULT 0 CHECK(persistent IN(0,1));
