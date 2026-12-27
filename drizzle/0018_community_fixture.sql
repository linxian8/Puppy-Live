CREATE TABLE community_fixture_viewers(uid INTEGER PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE, account_created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE community_fixture_users(uid INTEGER PRIMARY KEY, nickname TEXT NOT NULL,bio TEXT NOT NULL,avatar TEXT NOT NULL UNIQUE,avatar_b64 TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE community_fixture_posts(id INTEGER PRIMARY KEY, uid INTEGER NOT NULL REFERENCES community_fixture_users(uid) ON DELETE CASCADE,title TEXT NOT NULL,body TEXT NOT NULL,category TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX community_fixture_posts_uid ON community_fixture_posts(uid);
