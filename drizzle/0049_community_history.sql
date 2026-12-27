-- A viewer's private, bounded list of actually opened posts.
CREATE TABLE puppy_post_history(
 uid INTEGER NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 viewed INTEGER NOT NULL,
 PRIMARY KEY(uid,post)
);
--> statement-breakpoint
CREATE INDEX puppy_post_history_recent ON puppy_post_history(uid,viewed DESC,post DESC);
