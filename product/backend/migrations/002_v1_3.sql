-- Contract v1.1-v1.3: child time zone, push tokens, device release flow
ALTER TABLE children ADD COLUMN time_zone text NOT NULL DEFAULT 'Asia/Dubai';

ALTER TABLE devices
  ADD COLUMN push_provider text CHECK (push_provider IN ('fcm','apns')),
  ADD COLUMN push_token text,
  ADD COLUMN push_token_updated_at timestamptz;

-- One-time release ticket: lets a removed (revoked) device connect exactly once more with its old token
-- to receive the `release` command. Consumed when the device acks (WS) or receives it (HTTP).
CREATE TABLE device_releases (
  device_id    uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  command_id   uuid NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  delivered_at timestamptz,
  consumed_at  timestamptz
);
