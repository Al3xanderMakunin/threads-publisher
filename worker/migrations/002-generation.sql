CREATE OR REPLACE FUNCTION next_generation_slot(after_time timestamptz, slot_time time, zone text)
RETURNS timestamptz LANGUAGE sql STABLE STRICT AS $$
  SELECT min(local_slot AT TIME ZONE zone)
  FROM (
    SELECT ((after_time AT TIME ZONE zone)::date + day_offset) + slot_time AS local_slot
    FROM generate_series(0, 3) AS days(day_offset)
  ) candidates
  WHERE (local_slot AT TIME ZONE zone) > after_time
    AND ((local_slot AT TIME ZONE zone) AT TIME ZONE zone) = local_slot;
$$;

CREATE TABLE IF NOT EXISTS generation_schedule (
  workspace_id text NOT NULL REFERENCES "organization"(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  brief text NOT NULL CHECK (char_length(brief) BETWEEN 1 AND 4000),
  created_by text NOT NULL,
  local_time time NOT NULL,
  time_zone text NOT NULL,
  lead_minutes integer NOT NULL CHECK (lead_minutes BETWEEN 1 AND 720),
  next_slot timestamptz NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX IF NOT EXISTS generation_schedule_due_idx
  ON generation_schedule (next_slot) WHERE enabled;
CREATE UNIQUE INDEX IF NOT EXISTS generation_schedule_active_slot_idx
  ON generation_schedule (workspace_id, local_time, time_zone) WHERE enabled;

CREATE TABLE IF NOT EXISTS generation_job (
  id uuid PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES "organization"(id) ON DELETE CASCADE,
  schedule_id uuid,
  publish_at timestamptz,
  brief text NOT NULL CHECK (char_length(brief) BETWEEN 1 AND 4000),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  error_code text,
  post_id uuid,
  UNIQUE (workspace_id, schedule_id, publish_at),
  FOREIGN KEY (workspace_id, schedule_id) REFERENCES generation_schedule ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, post_id) REFERENCES editorial_post ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS generation_job_due_idx ON generation_job (available_at) WHERE status IN ('queued', 'running');
CREATE INDEX IF NOT EXISTS generation_job_workspace_idx ON generation_job (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS generation_budget (
  workspace_id text NOT NULL REFERENCES "organization"(id) ON DELETE CASCADE,
  utc_day date NOT NULL,
  attempts integer NOT NULL,
  PRIMARY KEY (workspace_id, utc_day)
);
