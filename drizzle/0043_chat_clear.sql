-- Durable one-way conversation watermarks: no chat record is removed or rewritten.
ALTER TABLE puppy_chat_list_preferences ADD COLUMN cleared_after INTEGER NOT NULL DEFAULT 0 CHECK(cleared_after>=0);
--> statement-breakpoint
ALTER TABLE puppy_chat_list_preferences ADD COLUMN cleared_at INTEGER NOT NULL DEFAULT 0 CHECK(cleared_at>=0);
