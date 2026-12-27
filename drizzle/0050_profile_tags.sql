-- Optional self-described labels, private unless the account owner explicitly publishes.
CREATE TABLE puppy_profile_tags(
 uid INTEGER PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
 role TEXT NOT NULL DEFAULT '',
 interests TEXT NOT NULL DEFAULT '[]',
 is_public INTEGER NOT NULL DEFAULT 0 CHECK(is_public IN(0,1))
);
