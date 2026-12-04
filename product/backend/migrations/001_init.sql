-- KinGuard initial schema
CREATE TABLE families (
  id          uuid PRIMARY KEY,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE parents (
  id             uuid PRIMARY KEY,
  family_id      uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  email          text NOT NULL,
  display_name   text NOT NULL,
  password_hash  text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX parents_email_lower_idx ON parents (lower(email));
CREATE INDEX parents_family_idx ON parents (family_id);

CREATE TABLE children (
  id            uuid PRIMARY KEY,
  family_id     uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  display_name  text NOT NULL,
  birth_year    integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX children_family_idx ON children (family_id);

-- Current policy per child. `body` holds every Policy field except childId/version/updatedAt/bonusMinutesToday.
CREATE TABLE policies (
  child_id             uuid PRIMARY KEY REFERENCES children(id) ON DELETE CASCADE,
  version              integer NOT NULL,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  body                 jsonb NOT NULL,
  bonus_minutes        integer NOT NULL DEFAULT 0,
  bonus_date           date
);

-- Immutable history of every policy version (audit / rollback).
CREATE TABLE policy_versions (
  child_id    uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  policy      jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (child_id, version)
);

CREATE TABLE pairing_codes (
  code        text PRIMARY KEY,
  child_id    uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (
  id                      uuid PRIMARY KEY,
  child_id                uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  platform                text NOT NULL CHECK (platform IN ('android','fire','ios','windows')),
  model                   text NOT NULL,
  os_version              text NOT NULL,
  agent_version           text NOT NULL,
  token_hash              text NOT NULL UNIQUE,
  last_seen_at            timestamptz,
  applied_policy_version  integer NOT NULL DEFAULT 0,
  tamper_state            text NOT NULL DEFAULT 'ok' CHECK (tamper_state IN ('ok','warning','compromised')),
  offline_alerted         boolean NOT NULL DEFAULT false,
  created_at              timestamptz NOT NULL DEFAULT now(),
  revoked_at              timestamptz
);
CREATE INDEX devices_child_idx ON devices (child_id);

CREATE TABLE events (
  id           uuid PRIMARY KEY,
  device_id    uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  child_id     uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  type         text NOT NULL,
  occurred_at  timestamptz NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  data         jsonb NOT NULL
);
CREATE INDEX events_child_type_time_idx ON events (child_id, type, occurred_at);

CREATE TABLE commands (
  id          uuid PRIMARY KEY,
  device_id   uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  type        text NOT NULL,
  data        jsonb NOT NULL,
  issued_at   timestamptz NOT NULL DEFAULT now(),
  delivered   boolean NOT NULL DEFAULT false,
  acked_at    timestamptz
);
CREATE INDEX commands_device_idx ON commands (device_id, issued_at);

CREATE TABLE alerts (
  id          uuid PRIMARY KEY,
  child_id    uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  device_id   uuid REFERENCES devices(id) ON DELETE SET NULL,
  type        text NOT NULL,
  severity    text NOT NULL CHECK (severity IN ('info','warning','critical')),
  message     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read        boolean NOT NULL DEFAULT false
);
CREATE INDEX alerts_child_idx ON alerts (child_id, created_at DESC);

CREATE TABLE requests (
  id                uuid PRIMARY KEY,
  child_id          uuid NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  device_id         uuid REFERENCES devices(id) ON DELETE SET NULL,
  event_id          uuid,
  kind              text NOT NULL CHECK (kind IN ('more_time','unblock_app','unblock_site')),
  target            text,
  minutes           integer,
  message           text,
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','denied')),
  approved_minutes  integer,
  answered_by       uuid REFERENCES parents(id) ON DELETE SET NULL,
  answered_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX requests_child_status_idx ON requests (child_id, status);
