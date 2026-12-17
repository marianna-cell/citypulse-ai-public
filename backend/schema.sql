CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM ('resident', 'moderator', 'service', 'manager', 'auditor', 'admin');
CREATE TYPE report_status AS ENUM ('submitted', 'moderation', 'needs_clarification', 'published', 'assigned', 'scheduled', 'in_progress', 'awaiting_result', 'resolved', 'closed', 'rejected', 'duplicate', 'redirected', 'reopened');
CREATE TYPE complaint_status AS ENUM ('created', 'assigned', 'under_review', 'waiting_for_information', 'accepted', 'dismissed', 'escalated', 'closed');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login text UNIQUE NOT NULL,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  role user_role NOT NULL DEFAULT 'resident',
  organization_id uuid,
  service_area_id uuid,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code text UNIQUE NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 140),
  description text NOT NULL CHECK (char_length(description) BETWEEN 12 AND 4000),
  category text NOT NULL,
  latitude numeric(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  address text,
  status report_status NOT NULL DEFAULT 'submitted',
  priority text NOT NULL DEFAULT 'normal',
  assigned_to uuid REFERENCES users(id),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES reports(id),
  complainant_id uuid NOT NULL REFERENCES users(id),
  assigned_moderator_id uuid REFERENCES users(id),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 2000),
  status complaint_status NOT NULL DEFAULT 'created',
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  request_id text NOT NULL,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reports_status_updated_idx ON reports(status, updated_at);
CREATE INDEX complaints_status_created_idx ON complaints(status, created_at);
CREATE INDEX audit_entity_idx ON audit_events(entity_type, entity_id, created_at);
