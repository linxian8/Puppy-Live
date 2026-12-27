-- Additive community post types; all existing posts remain ordinary discussions.
ALTER TABLE posts ADD COLUMN kind TEXT NOT NULL DEFAULT 'discussion' CHECK(kind IN('discussion','question','poll','checkin'));
--> statement-breakpoint
ALTER TABLE posts ADD COLUMN poll_options TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
CREATE TABLE puppy_post_votes(
 post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 uid INTEGER NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 choice INTEGER NOT NULL CHECK(choice>=0 AND choice<6),
 updated INTEGER NOT NULL,
 PRIMARY KEY(post,uid)
);
--> statement-breakpoint
CREATE INDEX puppy_post_vote_counts ON puppy_post_votes(post,choice);
