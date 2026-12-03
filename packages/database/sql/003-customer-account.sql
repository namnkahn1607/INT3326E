BEGIN;

CREATE TABLE customer_default_addresses (
  "customerId" text PRIMARY KEY REFERENCES users(id),
  street text NOT NULL CHECK (char_length(street) BETWEEN 1 AND 255),
  area text NOT NULL CHECK (char_length(area) <= 255),
  details text NOT NULL CHECK (char_length(details) <= 500),
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  divisions jsonb CHECK (divisions IS NULL OR jsonb_typeof(divisions) = 'object'),
  "updatedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  CHECK (char_length(concat_ws(', ', NULLIF(details, ''), street, NULLIF(area, ''))) BETWEEN 5 AND 255)
);

CREATE TABLE notification_read_receipts (
  "notificationId" uuid PRIMARY KEY REFERENCES notifications(id) ON DELETE CASCADE,
  "readAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);

COMMIT;
