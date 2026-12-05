# db/migrations/ — P-POKER Turso migrations (SQLite DDL)

Migrations 0001–0005 copied VERBATIM from `extracted/000*.sql` (md5-verified);
0006 adds the room code. Applied in filename order by `scripts/db-setup.mjs`
(`npm run db:setup` with `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` set).
Re-runnable only on a fresh DB — the script has no migration journal, so
re-running against an already-migrated DB will fail on the duplicate DDL.

- `0001_initial.sql` — scaffold table `entries` (dropped in 0002).
- `0002_poker_sessions_players_hands.sql` — tables sessions/players/hands + 2 indexes.
- `0003_add_player_avatar.sql` — players.avatar_id DEFAULT 1.
- `0004_ba_cay_chuong_and_hand_results.sql` — sessions.chuong_player_id, hands.chuong_id/bet/steal_bet/results_json.
- `0005_add_chuong_win10_flag.sql` — hands.chuong_win10 DEFAULT 0.
- `0006_add_room_code.sql` — sessions.room_code TEXT NOT NULL DEFAULT '' + UNIQUE INDEX idx_sessions_room_code.
