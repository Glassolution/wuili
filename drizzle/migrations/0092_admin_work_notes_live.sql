-- Notas ao vivo do modo Work (12/12/2026): numa nota pública aberta pelos dois
-- sócios ao mesmo tempo, cada um vê o cursor do outro e a escrita e o desenho
-- chegam na hora. Tudo passa por um canal PRIVADO do Realtime por nota,
-- tópico "admin-work-note:<id da nota>" (broadcast + presence).
--
-- A policy "realtime_deny_all" (migration 20260715210641) continua valendo para
-- todo o resto: estas duas abrem só esse tópico, e só para quem pode ler aquela
-- nota pelas mesmas regras de admin_work_notes (admin, dono ou nota pública).
-- Nada de tabela nova; o texto e o desenho continuam salvos em admin_work_notes.

DROP POLICY IF EXISTS "admin_work_note_live_read" ON realtime.messages;
CREATE POLICY "admin_work_note_live_read" ON realtime.messages
  FOR SELECT TO authenticated
  USING (
    realtime.messages.extension IN ('broadcast', 'presence')
    AND (SELECT realtime.topic()) LIKE 'admin-work-note:%'
    AND private.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.admin_work_notes n
      WHERE n.id::text = split_part((SELECT realtime.topic()), ':', 2)
        AND (n.owner_id = (SELECT auth.uid()) OR n.is_public)
    )
  );

DROP POLICY IF EXISTS "admin_work_note_live_write" ON realtime.messages;
CREATE POLICY "admin_work_note_live_write" ON realtime.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    realtime.messages.extension IN ('broadcast', 'presence')
    AND (SELECT realtime.topic()) LIKE 'admin-work-note:%'
    AND private.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.admin_work_notes n
      WHERE n.id::text = split_part((SELECT realtime.topic()), ':', 2)
        AND (n.owner_id = (SELECT auth.uid()) OR n.is_public)
    )
  );
