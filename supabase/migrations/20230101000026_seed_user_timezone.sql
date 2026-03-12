-- Home Intelligence: Seed user timezone setting
-- Version: 025
-- Adds the user_timezone settings key used by the application for correct
-- local-time display and for converting naive local datetimes to UTC on save.

INSERT INTO settings (key, value, description)
VALUES (
  'user_timezone',
  'America/Argentina/Buenos_Aires',
  'Zona horaria IANA del usuario. Usada para convertir la hora ingresada en formularios a UTC y para mostrar timestamps con la hora local correcta.'
)
ON CONFLICT (key) DO NOTHING;
