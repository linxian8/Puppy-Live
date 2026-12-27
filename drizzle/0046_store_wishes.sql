-- Wishes are private suggestions between the two participants. Publishing a normal product
-- is a separate explicit owner action; wishes themselves never touch the coin ledger.
CREATE TABLE puppy_store_wishes(
 id INTEGER PRIMARY KEY AUTOINCREMENT, relation_id INTEGER NOT NULL REFERENCES relationships(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 20),
 note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=500),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','declined','withdrawn')),
 created INTEGER NOT NULL, changed INTEGER,
 nonce TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE INDEX puppy_store_wish_relation ON puppy_store_wishes(relation_id,id);
--> statement-breakpoint
ALTER TABLE puppy_store_products ADD COLUMN wish_id INTEGER REFERENCES puppy_store_wishes(id);
--> statement-breakpoint
CREATE UNIQUE INDEX puppy_store_wish_conversion ON puppy_store_products(wish_id) WHERE wish_id IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER puppy_store_wish_guard BEFORE INSERT ON puppy_store_wishes BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM relationships r WHERE r.id=NEW.relation_id AND r.active=1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))) THEN RAISE(ABORT,'STORE_RELATION') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_store_wish_product_guard BEFORE INSERT ON puppy_store_products WHEN NEW.wish_id IS NOT NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM puppy_store_wishes w JOIN relationships r ON r.id=w.relation_id WHERE w.id=NEW.wish_id AND w.status='pending' AND r.active=1 AND r.owner=NEW.owner AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))) THEN RAISE(ABORT,'STORE_WISH_CHANGED') END;
END;
--> statement-breakpoint
CREATE TRIGGER puppy_store_wish_end AFTER UPDATE OF active ON relationships WHEN OLD.active=1 AND NEW.active=0 BEGIN
 UPDATE puppy_store_wishes SET status='withdrawn',changed=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE relation_id=NEW.id AND status='pending' AND NOT EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.wish_id=puppy_store_wishes.id);
END;
--> statement-breakpoint
CREATE TRIGGER puppy_store_wish_block AFTER INSERT ON blocks BEGIN
 UPDATE puppy_store_wishes SET status='withdrawn',changed=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE relation_id IN(SELECT r.id FROM relationships r WHERE (r.owner=NEW.src AND r.dog=NEW.dst) OR (r.owner=NEW.dst AND r.dog=NEW.src)) AND status='pending' AND NOT EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.wish_id=puppy_store_wishes.id);
END;
