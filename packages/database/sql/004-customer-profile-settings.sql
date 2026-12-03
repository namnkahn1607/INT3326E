BEGIN;

CREATE TABLE customer_profile_settings (
  "customerId" text PRIMARY KEY REFERENCES users(id),
  "companyName" text CHECK (char_length("companyName") BETWEEN 1 AND 100),
  "avatarData" bytea CHECK (octet_length("avatarData") <= 524288),
  "avatarVersion" uuid,
  "updatedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  CHECK (("avatarData" IS NULL) = ("avatarVersion" IS NULL))
);

COMMIT;
