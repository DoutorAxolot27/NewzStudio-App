-- Fase 0.2.1: o que já vem pronto em cada canal, playlists, medidas do vídeo e lixeira.

-- NULL: o vídeo está em uso. Com data, está na lixeira desde então.
ALTER TABLE videos ADD COLUMN deleted_at TEXT;

-- NULL: a tela ainda não conseguiu medir o arquivo.
ALTER TABLE files ADD COLUMN width INTEGER;
ALTER TABLE files ADD COLUMN height INTEGER;
ALTER TABLE files ADD COLUMN seconds REAL;

-- Identificadores das playlists no YouTube.
ALTER TABLE drafts ADD COLUMN playlists_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(playlists_json));

-- O que os vídeos novos de um canal já trazem preenchido, separado por formato.
CREATE TABLE presets (
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('video', 'short')),
  title_start TEXT NOT NULL,
  title_end TEXT NOT NULL,
  description TEXT NOT NULL,
  tags_json TEXT NOT NULL CHECK (json_valid(tags_json)),
  category TEXT NOT NULL,
  language TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('private', 'unlisted', 'public', 'scheduled')),
  -- NULL: perguntar em cada vídeo.
  made_for_kids INTEGER CHECK (made_for_kids IN (0, 1)),
  playlists_json TEXT NOT NULL CHECK (json_valid(playlists_json)),
  -- Horários de costume, como ["12:00", "18:00"], no fuso da tela.
  times_json TEXT NOT NULL CHECK (json_valid(times_json)),
  PRIMARY KEY (channel_id, format)
) STRICT;

-- As playlists de cada canal, como o YouTube as informou da última vez.
CREATE TABLE playlists (
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (channel_id, id)
) STRICT;

-- 1: a pessoa também deixou o aplicativo mexer em playlists.
ALTER TABLE connections ADD COLUMN playlists INTEGER NOT NULL DEFAULT 0 CHECK (playlists IN (0, 1));

ALTER TABLE uploads ADD COLUMN playlists TEXT NOT NULL DEFAULT ''
  CHECK (playlists IN ('', 'pendente', 'ok', 'falhou'));
ALTER TABLE uploads ADD COLUMN playlists_error TEXT NOT NULL DEFAULT '';
