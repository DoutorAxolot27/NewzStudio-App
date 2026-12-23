-- Fase 0.1. AUTOINCREMENT evita reutilizar o id de um item excluído.

CREATE TABLE google_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alias TEXT NOT NULL,
  position INTEGER NOT NULL
) STRICT;

CREATE TABLE channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  color TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  profile_id INTEGER REFERENCES google_profiles(id) ON DELETE SET NULL,
  position INTEGER NOT NULL
) STRICT;
CREATE INDEX channels_profile ON channels(profile_id);

CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE TABLE videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  idea TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL CHECK (stage IN
    ('ideia', 'roteiro', 'gravacao', 'edicao', 'revisao', 'pronto', 'enviado', 'publicado')),
  format TEXT NOT NULL CHECK (format IN ('video', 'short', 'live')),
  scheduled_at_utc TEXT,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
CREATE INDEX videos_stage ON videos(stage, position);
CREATE INDEX videos_channel ON videos(channel_id);
CREATE INDEX videos_project ON videos(project_id);

CREATE TABLE drafts (
  video_id INTEGER PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
  description TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json)),
  language TEXT NOT NULL DEFAULT 'pt-BR'
) STRICT;

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER REFERENCES videos(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  due_on TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
CREATE INDEX tasks_video ON tasks(video_id);

CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  links TEXT NOT NULL DEFAULT '',
  credits TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json))
) STRICT;
CREATE INDEX templates_channel ON templates(channel_id);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
