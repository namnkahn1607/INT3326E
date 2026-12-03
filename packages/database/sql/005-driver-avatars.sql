BEGIN;

CREATE TABLE driver_avatars (
  "driverId" text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  "avatarData" bytea NOT NULL CHECK (octet_length("avatarData") BETWEEN 1 AND 524288)
);

COMMIT;
