CREATE TABLE puppy_device_shares (
 relation_id INTEGER NOT NULL REFERENCES relationships(id),
 relation_version INTEGER NOT NULL,
 device_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('trapped','dglab')),
 label TEXT NOT NULL,
 battery INTEGER CHECK(battery BETWEEN 0 AND 100),
 measured_at INTEGER,
 updated INTEGER NOT NULL,
 PRIMARY KEY(relation_id, device_id)
);
--> statement-breakpoint
CREATE INDEX puppy_device_shares_scope ON puppy_device_shares(relation_id,relation_version);
