-- Shared coin account is scoped to a directional relationship. Append-only journal.
CREATE TABLE puppy_coin_ledger(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 relation_id INTEGER NOT NULL REFERENCES relationships(id),
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount<>0 AND abs(amount)<=100000000),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 created INTEGER NOT NULL,
 nonce TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE INDEX puppy_coin_relation ON puppy_coin_ledger(relation_id,id);
--> statement-breakpoint
CREATE TRIGGER puppy_coin_guard BEFORE INSERT ON puppy_coin_ledger BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM relationships r WHERE r.id=NEW.relation_id AND r.active=1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))) THEN RAISE(ABORT,'STORE_RELATION') END;
 SELECT CASE WHEN NEW.amount+COALESCE((SELECT SUM(amount) FROM puppy_coin_ledger WHERE relation_id=NEW.relation_id),0)<0 THEN RAISE(ABORT,'STORE_BALANCE') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_coin_no_update BEFORE UPDATE ON puppy_coin_ledger BEGIN SELECT RAISE(ABORT,'STORE_LEDGER_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER puppy_coin_no_delete BEFORE DELETE ON puppy_coin_ledger BEGIN SELECT RAISE(ABORT,'STORE_LEDGER_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TABLE puppy_store_products(
 id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(uid),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 20),
 price INTEGER NOT NULL CHECK(typeof(price)='integer' AND price BETWEEN 1 AND 100000000),
 expires_on TEXT NOT NULL,
 stock INTEGER CHECK(stock IS NULL OR (typeof(stock)='integer' AND stock>=0)),
 per_dog_limit INTEGER CHECK(per_dog_limit IS NULL OR (typeof(per_dog_limit)='integer' AND per_dog_limit>=1)),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','removed','deleted')),
 revision INTEGER NOT NULL DEFAULT 1,
 created INTEGER NOT NULL, updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX puppy_store_owner ON puppy_store_products(owner,status,id);
--> statement-breakpoint
CREATE TABLE puppy_store_tickets(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 relation_id INTEGER NOT NULL REFERENCES relationships(id), product_id INTEGER NOT NULL REFERENCES puppy_store_products(id),
 item_name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 100000000), product_revision INTEGER NOT NULL,
 owner_name TEXT NOT NULL, dog_name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','used','cancelled')),
 redeemed INTEGER NOT NULL, changed INTEGER,
 nonce TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE INDEX puppy_store_ticket_pair ON puppy_store_tickets(relation_id,product_id,status);
--> statement-breakpoint
CREATE TRIGGER puppy_store_purchase_guard BEFORE INSERT ON puppy_store_tickets BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM relationships r JOIN puppy_store_products p ON p.owner=r.owner WHERE r.id=NEW.relation_id AND r.active=1 AND p.id=NEW.product_id AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))) THEN RAISE(ABORT,'STORE_RELATION') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.id=NEW.product_id AND p.status='active' AND p.expires_on>=date(NEW.redeemed/1000,'unixepoch','+8 hours') AND p.price=NEW.price AND p.revision=NEW.product_revision AND p.name=NEW.item_name) THEN RAISE(ABORT,'STORE_CHANGED') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.id=NEW.product_id AND p.stock=0) THEN RAISE(ABORT,'STORE_SOLD_OUT') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.id=NEW.product_id AND p.per_dog_limit IS NOT NULL AND p.per_dog_limit<=(SELECT count(*) FROM puppy_store_tickets t WHERE t.relation_id=NEW.relation_id AND t.product_id=p.id AND t.status<>'cancelled')) THEN RAISE(ABORT,'STORE_LIMIT') END;
 SELECT CASE WHEN (SELECT COALESCE(SUM(amount),0) FROM puppy_coin_ledger WHERE relation_id=NEW.relation_id)<NEW.price THEN RAISE(ABORT,'STORE_BALANCE') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_store_purchase_apply AFTER INSERT ON puppy_store_tickets BEGIN
 UPDATE puppy_store_products SET stock=stock-1 WHERE id=NEW.product_id AND stock IS NOT NULL;
 INSERT INTO puppy_coin_ledger(relation_id,amount,reason,created,nonce) VALUES(NEW.relation_id,-NEW.price,'兑换 · '||NEW.item_name,NEW.redeemed,'store:purchase:'||NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_store_ticket_transition BEFORE UPDATE ON puppy_store_tickets BEGIN
 SELECT CASE WHEN OLD.status<>'pending' OR NEW.status NOT IN('used','cancelled') OR NEW.relation_id<>OLD.relation_id OR NEW.product_id<>OLD.product_id OR NEW.price<>OLD.price OR NEW.item_name<>OLD.item_name OR NEW.nonce<>OLD.nonce OR NEW.redeemed<>OLD.redeemed OR NEW.owner_name<>OLD.owner_name OR NEW.dog_name<>OLD.dog_name OR NEW.product_revision<>OLD.product_revision OR NEW.changed IS NULL THEN RAISE(ABORT,'STORE_TICKET_CHANGED') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM relationships r WHERE r.id=NEW.relation_id AND r.active=1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))) THEN RAISE(ABORT,'STORE_RELATION') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_store_refund AFTER UPDATE ON puppy_store_tickets WHEN NEW.status='cancelled' BEGIN
 UPDATE puppy_store_products SET stock=stock+1 WHERE id=NEW.product_id AND stock IS NOT NULL AND status<>'deleted';
 INSERT INTO puppy_coin_ledger(relation_id,amount,reason,created,nonce) VALUES(NEW.relation_id,NEW.price,'取消兑换 · '||NEW.item_name,NEW.changed,'store:refund:'||NEW.id);
END;
