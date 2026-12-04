-- Run as the schema owner before enabling DRIVER_SINGLE_SESSION_ENABLED.
CREATE TABLE IF NOT EXISTS driver_auth_sessions (
  "driverId" text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  "tokenHash" text NOT NULL CHECK (length("tokenHash") = 64),
  "expiresAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL DEFAULT clock_timestamp()
);
