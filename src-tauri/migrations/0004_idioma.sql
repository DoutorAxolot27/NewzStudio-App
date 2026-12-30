-- Fase 0.2.5: o aplicativo também fala inglês e começa no idioma do computador.
-- Quem já usava continua em português até escolher outro em Configurações.
INSERT INTO settings (key, value)
SELECT 'language', 'pt'
WHERE EXISTS (SELECT 1 FROM settings) OR EXISTS (SELECT 1 FROM channels);
