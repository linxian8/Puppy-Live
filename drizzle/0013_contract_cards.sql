-- Contract event metadata is assigned only by trusted database triggers, never by a message sender.
CREATE TABLE puppy_contract_message(
 message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
 contract_id INTEGER NOT NULL REFERENCES puppy_contracts(id),
 relation_id INTEGER NOT NULL REFERENCES relationships(id),
 revision INTEGER NOT NULL,
 event TEXT NOT NULL CHECK(event IN('invited','amended','returned','review','signed','recalled','withdrawn','retry'))
);
--> statement-breakpoint
-- Link legacy notices only when a persisted contract event matches its directional pair,
-- exact server timestamp, and canonical message body uniquely. Older unrecorded revisions stay text.
WITH candidates AS (
 SELECT m.id message_id,c.id contract_id,c.relation_id,c.revision,
 CASE WHEN c.state='invited' AND m.body='主人邀请你签署修改后的认主契约' THEN 'amended' ELSE c.state END event,
 count(*) OVER(PARTITION BY c.id) candidate_count
 FROM puppy_contracts c JOIN relationships r ON r.id=c.relation_id
 JOIN messages m ON m.created=c.updated AND m.img IS NULL
 AND m.src=CASE WHEN c.state IN('returned','review') THEN r.dog ELSE r.owner END
 AND m.dst=CASE WHEN c.state IN('returned','review') THEN r.owner ELSE r.dog END
 AND ((c.state='invited' AND m.body IN('有一份新的契约邀请','主人邀请你签署修改后的认主契约')) OR
      (c.state='returned' AND m.body IN('契约已退回修改','契约修改请求')) OR
      (c.state='review' AND m.body='契约已提交签署') OR
      (c.state='signed' AND c.signed_at=m.created AND m.body='契约证书已生成'))
 WHERE c.shared=1 AND r.active=1 AND length(m.nonce)=32 AND m.nonce NOT GLOB '*[^0-9a-f]*'
 AND NOT EXISTS(SELECT 1 FROM relationship_message rm WHERE rm.message_id=m.id)
)
INSERT OR IGNORE INTO puppy_contract_message(message_id,contract_id,relation_id,revision,event)
SELECT message_id,contract_id,relation_id,revision,event FROM candidates WHERE candidate_count=1;
--> statement-breakpoint
DROP TRIGGER puppy_contract_invite_note;
--> statement-breakpoint
DROP TRIGGER puppy_contract_update_note;
--> statement-breakpoint
CREATE TRIGGER puppy_contract_invite_note AFTER INSERT ON puppy_contracts WHEN NEW.state='invited'
BEGIN
 INSERT INTO messages(src,dst,body,nonce,created)
 SELECT owner,dog,'有一份新的契约邀请',lower(hex(randomblob(16))),NEW.updated FROM relationships WHERE id=NEW.relation_id AND active=1;
 INSERT INTO puppy_contract_message SELECT last_insert_rowid(),NEW.id,NEW.relation_id,NEW.revision,'invited' WHERE changes()=1;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_contract_update_note AFTER UPDATE OF state ON puppy_contracts
WHEN (NEW.state='invited' AND OLD.state IN('draft','returned','signed')) OR (NEW.state IN('returned','review','signed') AND NEW.state<>OLD.state)
BEGIN
 INSERT INTO messages(src,dst,body,nonce,created)
 SELECT CASE WHEN NEW.state IN('returned','review') THEN dog ELSE owner END,
 CASE WHEN NEW.state IN('returned','review') THEN owner ELSE dog END,
 CASE NEW.state WHEN 'returned' THEN '契约修改请求' WHEN 'review' THEN '契约已提交签署' WHEN 'signed' THEN '契约证书已生成'
 ELSE CASE WHEN OLD.state='signed' THEN '主人邀请你签署修改后的认主契约' ELSE '有一份新的契约邀请' END END,
 lower(hex(randomblob(16))),NEW.updated FROM relationships WHERE id=NEW.relation_id AND active=1;
 INSERT INTO puppy_contract_message SELECT last_insert_rowid(),NEW.id,NEW.relation_id,NEW.revision,CASE WHEN NEW.state='invited' AND OLD.state='signed' THEN 'amended' ELSE NEW.state END WHERE changes()=1;
END;
