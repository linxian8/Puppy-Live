-- System inbox read markers are independent of DM receipts, push notification
-- settings and announcement popup acknowledgment. Only existing authorized rows
-- can be marked read by the system inbox API.
CREATE TABLE puppy_system_message_reads(
 uid INTEGER NOT NULL REFERENCES users(uid),
 event_key TEXT NOT NULL,
 read_at INTEGER NOT NULL,
 PRIMARY KEY(uid,event_key)
);
