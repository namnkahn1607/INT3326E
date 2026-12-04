BEGIN;
CREATE TABLE shipment_quotes (
  id uuid PRIMARY KEY,
  "customerId" text NOT NULL REFERENCES users(id),
  "requestHash" text NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  price jsonb NOT NULL CHECK (jsonb_typeof(price) = 'object'),
  "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  "expiresAt" timestamptz NOT NULL DEFAULT clock_timestamp() + interval '10 minutes',
  "shipmentId" text UNIQUE REFERENCES shipments(id),
  CHECK ("expiresAt" > "createdAt")
);
CREATE INDEX shipment_quotes_customer ON shipment_quotes ("customerId", "createdAt" DESC);
CREATE INDEX shipment_quotes_reuse ON shipment_quotes ("customerId", "requestHash", "expiresAt") WHERE "shipmentId" IS NULL;
CREATE TABLE shipment_routing_budget (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  "nextAllowedAt" timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z',
  period text NOT NULL DEFAULT '',
  requests integer NOT NULL DEFAULT 0 CHECK (requests >= 0)
);
INSERT INTO shipment_routing_budget (id) VALUES (true);
CREATE TABLE shipment_pricing (
  "shipmentId" text PRIMARY KEY REFERENCES shipments(id),
  "quoteId" uuid NOT NULL UNIQUE REFERENCES shipment_quotes(id),
  price jsonb NOT NULL CHECK (jsonb_typeof(price) = 'object'),
  "confirmedAt" timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMIT;
