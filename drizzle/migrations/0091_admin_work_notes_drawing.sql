-- Desenho das notas do Workspace (pincel, lápis e marca-texto da barra de baixo da nota).
-- Os traços ficam numa lista JSON na própria nota: quem pode editar a nota (dono, ou
-- qualquer admin se ela for pública) pode desenhar nela. As policies da 0087 valem igual.

ALTER TABLE public.admin_work_notes
  ADD COLUMN IF NOT EXISTS drawing jsonb NOT NULL DEFAULT '[]'::jsonb;

-- sempre uma lista, e no máximo ~2 MB de traços por nota
ALTER TABLE public.admin_work_notes
  DROP CONSTRAINT IF EXISTS admin_work_notes_drawing_shape;
ALTER TABLE public.admin_work_notes
  ADD CONSTRAINT admin_work_notes_drawing_shape
  CHECK (jsonb_typeof(drawing) = 'array' AND octet_length(drawing::text) <= 2000000);

-- o painel passa a poder gravar o desenho (o UPDATE continua só nas colunas liberadas)
GRANT UPDATE (drawing) ON TABLE public.admin_work_notes TO authenticated;
