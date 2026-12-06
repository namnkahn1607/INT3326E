BEGIN;

CREATE TABLE auto_dispatch_policy (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  "updatedByUserId" text REFERENCES users(id),
  "cursorCreatedAt" timestamptz(3),
  "cursorShipmentId" text,
  "updatedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  CHECK (NOT enabled OR "updatedByUserId" IS NOT NULL)
);
INSERT INTO auto_dispatch_policy (id) VALUES (true);

CREATE TABLE driver_dispatch_availability (
  "driverId" text PRIMARY KEY REFERENCES users(id),
  available boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'AUTO' CHECK (mode IN ('AUTO','CONFIRM','PAUSED')),
  "sharingLocation" boolean NOT NULL DEFAULT true,
  "expiresAt" timestamptz(3) NOT NULL,
  "updatedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE auto_dispatch_decisions (
  id uuid PRIMARY KEY,
  "shipmentId" text NOT NULL REFERENCES shipments(id),
  "driverId" text NOT NULL REFERENCES users(id),
  "statusEventId" uuid UNIQUE NOT NULL REFERENCES shipment_status_events(id),
  "algorithmVersion" text NOT NULL DEFAULT 'DISTANCE_V1',
  "distanceMeters" double precision NOT NULL CHECK ("distanceMeters" BETWEEN 0 AND 5000),
  "activeShipmentCountBefore" integer NOT NULL CHECK ("activeShipmentCountBefore" BETWEEN 0 AND 2),
  "locationClientTimestamp" timestamptz(3) NOT NULL,
  "locationReceivedAt" timestamptz(3) NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX auto_dispatch_decisions_shipment ON auto_dispatch_decisions ("shipmentId", "createdAt" DESC);

CREATE TABLE auto_dispatch_offers (
  id uuid PRIMARY KEY,
  "shipmentId" text NOT NULL REFERENCES shipments(id),
  "driverId" text NOT NULL REFERENCES users(id),
  "actorUserId" text NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REJECTED','EXPIRED','CANCELLED')),
  "distanceMeters" double precision NOT NULL CHECK ("distanceMeters" BETWEEN 0 AND 5000),
  "expiresAt" timestamptz(3) NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "resolvedAt" timestamptz(3),
  "responseSource" text CHECK ("responseSource" IN ('AUTO','DRIVER'))
);
CREATE UNIQUE INDEX auto_dispatch_offer_shipment_pending ON auto_dispatch_offers ("shipmentId") WHERE status='PENDING';
CREATE UNIQUE INDEX auto_dispatch_offer_driver_pending ON auto_dispatch_offers ("driverId") WHERE status='PENDING';
CREATE INDEX auto_dispatch_offer_history ON auto_dispatch_offers ("shipmentId","driverId",status);
CREATE INDEX shipment_events_driver_assignment ON shipment_status_events ("newDriverId", "occurredAt" DESC)
  WHERE action IN ('ASSIGNED', 'REASSIGNED');

COMMIT;
