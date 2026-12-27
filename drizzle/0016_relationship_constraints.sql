-- Friendship now has its own consent state; replace the legacy mutual-follow guards.
-- Existing active relationships and historical agreements are retained untouched.
DROP TRIGGER IF EXISTS relationship_submit_guard;
--> statement-breakpoint
DROP TRIGGER IF EXISTS relationship_accept_guard;
--> statement-breakpoint
CREATE TRIGGER relationship_submit_guard BEFORE INSERT ON relationship_proposals
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(NEW.owner,NEW.dog) AND f.hi=max(NEW.owner,NEW.dog) AND f.status='accepted') OR EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.owner AND dst=NEW.dog) OR (src=NEW.dog AND dst=NEW.owner)) THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN (NEW.kind='create' AND EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog)) OR (NEW.kind='revise' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=1 AND version=NEW.base_version)) OR (NEW.kind='restore' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=0 AND version=NEW.base_version)) THEN RAISE(ABORT,'REL_CHANGED') END;
 -- Check other active edges in both role directions. An agreement may constrain the
 -- proposed edge, and the proposed agreement must also be consistent with prior edges.
 -- The exact edge being revised is excluded; a reverse edge counts as another relation.
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM relationships r
  WHERE r.active=1 AND NOT(r.owner=NEW.owner AND r.dog=NEW.dog) AND (
   (r.owner=NEW.owner AND (r.owner_no_dog=1 OR NEW.owner_no_dog=1))
   OR (r.dog=NEW.owner AND (r.dog_no_dog=1 OR NEW.owner_no_owner=1))
   OR (r.owner=NEW.dog AND (r.owner_no_owner=1 OR NEW.dog_no_dog=1))
   OR (r.dog=NEW.dog AND (r.dog_no_owner=1 OR NEW.dog_no_owner=1))
  )
 ) THEN RAISE(ABORT,'REL_CONFLICT') END;
END;
--> statement-breakpoint
CREATE TRIGGER relationship_counter_guard BEFORE UPDATE OF version ON relationship_proposals
WHEN NEW.status='pending' AND OLD.status='pending' AND NEW.version<>OLD.version
BEGIN
 SELECT CASE WHEN NEW.proposer=OLD.proposer OR NEW.actor<>NEW.proposer THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(NEW.owner,NEW.dog) AND f.hi=max(NEW.owner,NEW.dog) AND f.status='accepted') OR EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.owner AND dst=NEW.dog) OR (src=NEW.dog AND dst=NEW.owner)) THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN (NEW.kind='create' AND EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog)) OR (NEW.kind='revise' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=1 AND version=NEW.base_version)) OR (NEW.kind='restore' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=0 AND version=NEW.base_version)) THEN RAISE(ABORT,'REL_CHANGED') END;
 -- Check other active edges in both role directions. An agreement may constrain the
 -- proposed edge, and the proposed agreement must also be consistent with prior edges.
 -- The exact edge being revised is excluded; a reverse edge counts as another relation.
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM relationships r
  WHERE r.active=1 AND NOT(r.owner=NEW.owner AND r.dog=NEW.dog) AND (
   (r.owner=NEW.owner AND (r.owner_no_dog=1 OR NEW.owner_no_dog=1))
   OR (r.dog=NEW.owner AND (r.dog_no_dog=1 OR NEW.owner_no_owner=1))
   OR (r.owner=NEW.dog AND (r.owner_no_owner=1 OR NEW.dog_no_dog=1))
   OR (r.dog=NEW.dog AND (r.dog_no_owner=1 OR NEW.dog_no_owner=1))
  )
 ) THEN RAISE(ABORT,'REL_CONFLICT') END;
END;
--> statement-breakpoint
CREATE TRIGGER relationship_accept_guard BEFORE UPDATE OF status ON relationship_proposals
WHEN NEW.status='accepted' AND OLD.status='pending'
BEGIN
 SELECT CASE WHEN NEW.actor=NEW.proposer THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(NEW.owner,NEW.dog) AND f.hi=max(NEW.owner,NEW.dog) AND f.status='accepted') OR EXISTS(SELECT 1 FROM blocks WHERE (src=NEW.owner AND dst=NEW.dog) OR (src=NEW.dog AND dst=NEW.owner)) THEN RAISE(ABORT,'REL_FRIEND') END;
 SELECT CASE WHEN (NEW.kind='create' AND EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog)) OR (NEW.kind='revise' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=1 AND version=NEW.base_version)) OR (NEW.kind='restore' AND NOT EXISTS(SELECT 1 FROM relationships WHERE owner=NEW.owner AND dog=NEW.dog AND active=0 AND version=NEW.base_version)) THEN RAISE(ABORT,'REL_CHANGED') END;
 -- Check other active edges in both role directions. An agreement may constrain the
 -- proposed edge, and the proposed agreement must also be consistent with prior edges.
 -- The exact edge being revised is excluded; a reverse edge counts as another relation.
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM relationships r
  WHERE r.active=1 AND NOT(r.owner=NEW.owner AND r.dog=NEW.dog) AND (
   (r.owner=NEW.owner AND (r.owner_no_dog=1 OR NEW.owner_no_dog=1))
   OR (r.dog=NEW.owner AND (r.dog_no_dog=1 OR NEW.owner_no_owner=1))
   OR (r.owner=NEW.dog AND (r.owner_no_owner=1 OR NEW.dog_no_dog=1))
   OR (r.dog=NEW.dog AND (r.dog_no_owner=1 OR NEW.dog_no_owner=1))
  )
 ) THEN RAISE(ABORT,'REL_CONFLICT') END;
END;
