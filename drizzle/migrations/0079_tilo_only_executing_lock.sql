-- Historical uncertainty is reconciled by authenticated ML GET, never replayed.
-- Per-proposal CAS prevents duplicate clicks; only actual execution reserves the listing.
DROP INDEX public.tilo_action_one_running_per_publication;
CREATE UNIQUE INDEX tilo_action_one_running_per_publication
  ON public.tilo_action_confirmations (publication_id)
  WHERE state = 'executing';