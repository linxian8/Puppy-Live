-- Manual archive material is stored once. Automatic records are live references to
-- existing group messages, task photos and signed contracts, never copied.
CREATE TABLE puppy_archive_uploads (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner INTEGER NOT NULL REFERENCES users(uid),
 author INTEGER NOT NULL REFERENCES users(uid),
 nonce TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('text','image','video','audio','file')),
 title TEXT NOT NULL,
 message TEXT NOT NULL DEFAULT '',
 file_name TEXT,
 mime TEXT,
 storage_key TEXT UNIQUE,
 bytes INTEGER NOT NULL DEFAULT 0,
 created INTEGER NOT NULL,
 deleted INTEGER,
 UNIQUE(author,nonce)
);
--> statement-breakpoint
CREATE INDEX puppy_archive_owner_order ON puppy_archive_uploads(owner,created,id);
--> statement-breakpoint
CREATE TABLE puppy_archive_favorites (
 uid INTEGER NOT NULL REFERENCES users(uid),
 owner INTEGER NOT NULL REFERENCES users(uid),
 item_key TEXT NOT NULL,
 created INTEGER NOT NULL,
 PRIMARY KEY(uid,owner,item_key)
);
