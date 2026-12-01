alter table public.utmify_order_events
  drop constraint utmify_order_events_result_check;

alter table public.utmify_order_events
  add constraint utmify_order_events_result_check
  check (
    result = any (
      array[
        'sent',
        'failed',
        'skipped_disabled',
        'skipped_duplicate',
        'skipped_too_old',
        'skipped_not_meta',
        'error'
      ]
    )
  );