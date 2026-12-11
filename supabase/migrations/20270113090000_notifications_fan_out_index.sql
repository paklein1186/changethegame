-- notify-fan-out vérifie qu'un objet n'a pas déjà été annoncé à une entité
-- (même type de notification, même entité, depuis la création de l'objet ou vers
-- le même lien). La table n'avait aucun index : sans celui-ci, chaque vérification
-- parcourrait toutes les notifications.
CREATE INDEX IF NOT EXISTS notifications_related_entity_type_idx
  ON public.notifications (related_entity_id, type, created_at);
