ALTER TABLE sessions ADD COLUMN room_code TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX idx_sessions_room_code ON sessions(room_code);
