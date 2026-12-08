CREATE TABLE IF NOT EXISTS editorial_post (
  workspace_id text NOT NULL REFERENCES "organization"(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  current_revision integer NOT NULL DEFAULT 1 CHECK (current_revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS editorial_revision (
  workspace_id text NOT NULL,
  post_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  author_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, post_id, revision),
  FOREIGN KEY (workspace_id, post_id) REFERENCES editorial_post ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS editorial_review (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id text NOT NULL,
  post_id uuid NOT NULL,
  revision integer NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  reviewer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, post_id, revision) REFERENCES editorial_revision ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS editorial_review_revision_idx
  ON editorial_review (workspace_id, post_id, revision, id DESC);

CREATE TABLE IF NOT EXISTS editorial_preview (
  id uuid PRIMARY KEY,
  workspace_id text NOT NULL,
  post_id uuid NOT NULL,
  revision integer NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  revoked_at timestamptz,
  FOREIGN KEY (workspace_id, post_id, revision) REFERENCES editorial_revision ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS editorial_preview_post_idx ON editorial_preview (workspace_id, post_id);
