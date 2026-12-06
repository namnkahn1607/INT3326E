BEGIN;

CREATE TABLE driver_avatar_submissions (
  id uuid PRIMARY KEY,
  "driverId" text NOT NULL REFERENCES users(id),
  "avatarData" bytea NOT NULL CHECK (octet_length("avatarData") BETWEEN 1 AND 524288),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','SUPERSEDED')),
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "reviewedAt" timestamptz(3),
  "reviewedByUserId" text REFERENCES users(id),
  reason text CHECK (char_length(reason) BETWEEN 5 AND 1000),
  CHECK (status NOT IN ('APPROVED','REJECTED') OR ("reviewedAt" IS NOT NULL AND "reviewedByUserId" IS NOT NULL)),
  CHECK (status <> 'REJECTED' OR reason IS NOT NULL)
);
ALTER TABLE driver_avatars ADD COLUMN "approvedSubmissionId" uuid REFERENCES driver_avatar_submissions(id);
CREATE TABLE driver_avatar_submission_heads (
  "driverId" text PRIMARY KEY REFERENCES users(id),
  "submissionId" uuid NOT NULL UNIQUE REFERENCES driver_avatar_submissions(id)
);
CREATE UNIQUE INDEX driver_avatar_pending ON driver_avatar_submissions ("driverId") WHERE status='PENDING';
CREATE INDEX driver_avatar_approved ON driver_avatar_submissions ("driverId","reviewedAt" DESC,id DESC) WHERE status='APPROVED';
CREATE INDEX driver_avatar_review_page ON driver_avatar_submissions (status,"createdAt" DESC,id DESC);

CREATE TABLE driver_restrictions (
  "driverId" text PRIMARY KEY REFERENCES users(id),
  suspended boolean NOT NULL,
  "desiredSuspended" boolean NOT NULL,
  "firebaseSynced" boolean NOT NULL DEFAULT false,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  "updatedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "updatedByUserId" text NOT NULL REFERENCES users(id),
  CHECK ("firebaseSynced" OR suspended),
  CHECK (NOT "firebaseSynced" OR suspended = "desiredSuspended")
);

CREATE TABLE shipment_driver_references (
  id uuid PRIMARY KEY,
  "shipmentId" text NOT NULL REFERENCES shipments(id),
  "driverId" text NOT NULL REFERENCES users(id),
  "avatarSubmissionId" uuid NOT NULL REFERENCES driver_avatar_submissions(id),
  "assignmentEventId" uuid NOT NULL UNIQUE REFERENCES shipment_status_events(id),
  legacy boolean NOT NULL DEFAULT false,
  "receiptConfirmedAt" timestamptz(3),
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX shipment_driver_references_history ON shipment_driver_references ("shipmentId","createdAt" DESC,id DESC);
CREATE INDEX shipment_driver_references_avatar ON shipment_driver_references ("avatarSubmissionId","shipmentId");

CREATE TABLE shipment_evidence (
  id uuid PRIMARY KEY,
  "referenceId" uuid NOT NULL REFERENCES shipment_driver_references(id),
  kind text NOT NULL CHECK (kind IN ('PICKUP_SELFIE','PICKUP_PARCEL','DELIVERY_PARCEL')),
  "imageData" bytea NOT NULL CHECK (octet_length("imageData") BETWEEN 1 AND 1048576),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  "uploadedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "sealedAt" timestamptz(3),
  UNIQUE ("referenceId",kind)
);

CREATE TABLE driver_reports (
  id uuid PRIMARY KEY,
  "referenceId" uuid NOT NULL REFERENCES shipment_driver_references(id),
  "customerId" text NOT NULL REFERENCES users(id),
  description text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 1000),
  state text NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN','IN_REVIEW','RESOLVED','DISMISSED')),
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "updatedAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  "reviewedByUserId" text REFERENCES users(id),
  resolution text CHECK (char_length(resolution) BETWEEN 5 AND 1000)
);
CREATE UNIQUE INDEX driver_report_open ON driver_reports ("referenceId","customerId") WHERE state IN ('OPEN','IN_REVIEW');
CREATE INDEX driver_report_page ON driver_reports (state,"createdAt" DESC,id DESC);
CREATE INDEX driver_report_reference_history ON driver_reports ("referenceId","createdAt" DESC,id DESC);
CREATE TABLE driver_report_actions (
  id uuid PRIMARY KEY,
  "reportId" uuid NOT NULL REFERENCES driver_reports(id),
  "actorUserId" text NOT NULL REFERENCES users(id),
  "fromState" text NOT NULL,
  "toState" text NOT NULL,
  reason text NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE driver_access_actions (
  id uuid PRIMARY KEY,
  "driverId" text NOT NULL REFERENCES users(id),
  "actorUserId" text NOT NULL REFERENCES users(id),
  "reportId" uuid REFERENCES driver_reports(id),
  suspended boolean NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX driver_report_action_history ON driver_report_actions ("reportId","createdAt",id);
CREATE INDEX driver_access_action_history ON driver_access_actions ("driverId","createdAt" DESC,id DESC);

CREATE TABLE driver_handover_actions (
  id uuid PRIMARY KEY,
  "shipmentId" text NOT NULL REFERENCES shipments(id),
  "statusEventId" uuid NOT NULL UNIQUE REFERENCES shipment_status_events(id),
  "fromDriverId" text NOT NULL REFERENCES users(id),
  "toDriverId" text NOT NULL REFERENCES users(id),
  "actorUserId" text NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);

COMMIT;
