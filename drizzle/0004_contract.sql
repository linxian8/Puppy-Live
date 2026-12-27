-- Private, bilateral keepsake contracts. A contract has no impact on relationship permissions.
CREATE TABLE puppy_contracts(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 relation_id INTEGER NOT NULL REFERENCES relationships(id),
 revision INTEGER NOT NULL DEFAULT 1,
 state TEXT NOT NULL CHECK(state IN('draft','invited','returned','review','signed','revoked')),
 shared INTEGER NOT NULL DEFAULT 0 CHECK(shared IN(0,1)),
 day TEXT NOT NULL,
 words TEXT NOT NULL DEFAULT '',
 signature TEXT NOT NULL DEFAULT '',
 ink TEXT NOT NULL DEFAULT '',
 voice TEXT NOT NULL DEFAULT '',
 created INTEGER NOT NULL,
 updated INTEGER NOT NULL,
 signed_at INTEGER,
 CHECK(revision>=1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX puppy_contract_current ON puppy_contracts(relation_id) WHERE state<>'revoked';
--> statement-breakpoint
CREATE INDEX puppy_contract_history ON puppy_contracts(relation_id,id DESC);
--> statement-breakpoint
CREATE TRIGGER puppy_contract_relation_end AFTER UPDATE OF active ON relationships
WHEN OLD.active=1 AND NEW.active=0
BEGIN
 UPDATE puppy_contracts SET state='revoked',revision=revision+1,words='',signature='',ink='',voice='',updated=NEW.updated WHERE relation_id=NEW.id AND state<>'revoked';
END;
--> statement-breakpoint
CREATE TRIGGER puppy_contract_invite_note AFTER INSERT ON puppy_contracts WHEN NEW.state='invited'
BEGIN
 INSERT INTO messages(src,dst,body,nonce,created)
 SELECT owner,dog,'有一份新的契约邀请',lower(hex(randomblob(16))),NEW.updated FROM relationships WHERE id=NEW.relation_id AND active=1;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_contract_update_note AFTER UPDATE OF state ON puppy_contracts
WHEN (NEW.state='invited' AND OLD.state IN('draft','returned')) OR (NEW.state IN('returned','review','signed') AND NEW.state<>OLD.state)
BEGIN
 INSERT INTO messages(src,dst,body,nonce,created)
 SELECT CASE WHEN NEW.state IN('returned','review') THEN dog ELSE owner END,
 CASE WHEN NEW.state IN('returned','review') THEN owner ELSE dog END,
 CASE NEW.state WHEN 'returned' THEN '契约已退回修改' WHEN 'review' THEN '契约已提交签署' WHEN 'signed' THEN '契约证书已生成' ELSE '有一份新的契约邀请' END,
 lower(hex(randomblob(16))),NEW.updated FROM relationships WHERE id=NEW.relation_id AND active=1;
END;
