BEGIN;

ALTER TABLE auto_dispatch_offers
  ADD COLUMN "offerSource" text NOT NULL DEFAULT 'AUTO' CHECK ("offerSource" IN ('AUTO', 'MANUAL')),
  ADD COLUMN "shipmentUpdatedAt" timestamptz(3),
  ALTER COLUMN "distanceMeters" DROP NOT NULL,
  ADD CHECK (("offerSource" = 'MANUAL') = ("distanceMeters" IS NULL)),
  ADD CHECK (("offerSource" = 'MANUAL') = ("shipmentUpdatedAt" IS NOT NULL));

DROP INDEX auto_dispatch_offer_driver_pending;
CREATE UNIQUE INDEX auto_dispatch_offer_driver_pending ON auto_dispatch_offers ("driverId")
  WHERE status = 'PENDING' AND "offerSource" = 'AUTO';
CREATE INDEX auto_dispatch_offer_driver_page ON auto_dispatch_offers ("driverId", "createdAt" DESC, id DESC);

COMMIT;
