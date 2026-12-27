-- Conversation list preferences belong only to the viewer.
CREATE TABLE puppy_chat_list_preferences(
 uid INTEGER NOT NULL REFERENCES users(uid),
 kind TEXT NOT NULL CHECK(kind IN('dm','group')),
 target INTEGER NOT NULL REFERENCES users(uid),
 pinned_at INTEGER NOT NULL DEFAULT 0,
 marked_unread INTEGER NOT NULL DEFAULT 0 CHECK(marked_unread IN(0,1)),
 PRIMARY KEY(uid,kind,target)
);
