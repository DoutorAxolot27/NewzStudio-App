-- Fase 0.2: publicação no YouTube.
-- Conexões e envios já dizem em qual plataforma: um canal daqui vai poder ter uma conta em cada uma,
-- e um vídeo, um envio para cada uma.

ALTER TABLE drafts ADD COLUMN category TEXT NOT NULL DEFAULT '22';
ALTER TABLE drafts ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private'
  CHECK (visibility IN ('private', 'unlisted', 'public', 'scheduled'));
-- NULL: a pessoa ainda não respondeu se o vídeo é feito para crianças.
ALTER TABLE drafts ADD COLUMN made_for_kids INTEGER CHECK (made_for_kids IN (0, 1));
ALTER TABLE drafts ADD COLUMN synthetic INTEGER NOT NULL DEFAULT 0 CHECK (synthetic IN (0, 1));

-- Onde estão o vídeo e a thumbnail neste computador. O arquivo nunca é copiado nem alterado.
CREATE TABLE files (
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('video', 'thumb')),
  path TEXT NOT NULL,
  size INTEGER NOT NULL,
  modified INTEGER NOT NULL,
  PRIMARY KEY (video_id, kind)
) STRICT;

-- O canal do YouTube que autorizou cada canal daqui. A autorização em si fica no cofre do sistema.
CREATE TABLE connections (
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'youtube',
  youtube_id TEXT NOT NULL,
  title TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'expirada')),
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (channel_id, platform),
  UNIQUE (platform, youtube_id)
) STRICT;

-- `request_json` é o que a pessoa confirmou. Editar o vídeo depois não muda um envio já pedido.
CREATE TABLE uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'youtube',
  youtube_id TEXT NOT NULL,
  request_json TEXT NOT NULL CHECK (json_valid(request_json)),
  state TEXT NOT NULL DEFAULT 'fila'
    CHECK (state IN ('fila', 'enviando', 'pausado', 'falhou', 'cancelado', 'enviado')),
  sent INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  -- Quando o YouTube abriu a sessão de envio. Depois disso, o vídeo pode já ter chegado lá.
  started_at TEXT,
  remote_id TEXT,
  remote_state TEXT NOT NULL DEFAULT ''
    CHECK (remote_state IN ('', 'processando', 'pronto', 'recusado', 'removido')),
  remote_privacy TEXT NOT NULL DEFAULT '',
  thumb TEXT NOT NULL DEFAULT '' CHECK (thumb IN ('', 'pendente', 'ok', 'falhou')),
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  finished_at TEXT
) STRICT;
CREATE INDEX uploads_video ON uploads(video_id);
-- Um vídeo tem no máximo um envio em aberto em cada plataforma.
CREATE UNIQUE INDEX uploads_open ON uploads(video_id, platform)
  WHERE state IN ('fila', 'enviando', 'pausado', 'falhou');
