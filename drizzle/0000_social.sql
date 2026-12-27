CREATE TABLE users(uid INTEGER PRIMARY KEY AUTOINCREMENT, nickname TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', avatar TEXT, cover TEXT, salt TEXT NOT NULL, password TEXT NOT NULL, created INTEGER NOT NULL, dm_open INTEGER NOT NULL DEFAULT 1, alerts INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
INSERT INTO sqlite_sequence(name,seq) VALUES('users',10000000);
--> statement-breakpoint
CREATE TABLE sessions(token TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(uid) ON DELETE CASCADE, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE follows(src INTEGER NOT NULL REFERENCES users(uid), dst INTEGER NOT NULL REFERENCES users(uid), created INTEGER NOT NULL, PRIMARY KEY(src,dst));
--> statement-breakpoint
CREATE TABLE blocks(src INTEGER NOT NULL REFERENCES users(uid), dst INTEGER NOT NULL REFERENCES users(uid), PRIMARY KEY(src,dst));
--> statement-breakpoint
CREATE TABLE posts(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL REFERENCES users(uid), title TEXT NOT NULL, body TEXT NOT NULL, category TEXT NOT NULL, img TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, featured INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE comments(id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, uid INTEGER NOT NULL REFERENCES users(uid), body TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE likes(uid INTEGER NOT NULL REFERENCES users(uid), post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, PRIMARY KEY(uid,post));
--> statement-breakpoint
CREATE TABLE bookmarks(uid INTEGER NOT NULL REFERENCES users(uid), post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, PRIMARY KEY(uid,post));
--> statement-breakpoint
CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT, src INTEGER NOT NULL REFERENCES users(uid), dst INTEGER NOT NULL REFERENCES users(uid), body TEXT NOT NULL, img TEXT, nonce TEXT NOT NULL, created INTEGER NOT NULL, read_at INTEGER, UNIQUE(src,nonce));
--> statement-breakpoint
CREATE INDEX message_pair ON messages(src,dst,id);
--> statement-breakpoint
CREATE TABLE greetings(src INTEGER NOT NULL,dst INTEGER NOT NULL, PRIMARY KEY(src,dst));
--> statement-breakpoint
CREATE TABLE mute(src INTEGER NOT NULL,dst INTEGER NOT NULL, PRIMARY KEY(src,dst));
--> statement-breakpoint
CREATE TABLE media(id TEXT PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(uid), mime TEXT NOT NULL, purpose TEXT NOT NULL, entity INTEGER, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE limits(key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, n INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE reports(id INTEGER PRIMARY KEY AUTOINCREMENT, uid INTEGER NOT NULL, target_type TEXT NOT NULL,target INTEGER NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL);
