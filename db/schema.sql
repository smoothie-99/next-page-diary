BEGIN;
CREATE SCHEMA IF NOT EXISTS nextpage_t07;
SET LOCAL search_path = nextpage_t07;
REVOKE ALL ON SCHEMA nextpage_t07 FROM PUBLIC;

CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 username text UNIQUE NOT NULL CHECK(username ~ '^[a-z0-9_]{3,32}$'),
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS observations (
 user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 state jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS imports (
 user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS plans (
 owner_id uuid NOT NULL REFERENCES users,

 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_review_id uuid UNIQUE, applied_improvement text,
 created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS plans_owner ON plans(owner_id);
CREATE TABLE IF NOT EXISTS plan_versions (
 plan_id uuid REFERENCES plans, version integer CHECK(version>0),
 title text NOT NULL, start_date date NOT NULL, end_date date NOT NULL,
 priority smallint NOT NULL CHECK(priority BETWEEN 1 AND 3),
 success_criteria text NOT NULL, estimated_minutes integer NOT NULL CHECK(estimated_minutes>0),
 change_reason text, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(plan_id,version), CHECK(end_date>=start_date)
);
CREATE TABLE IF NOT EXISTS tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan_id uuid NOT NULL REFERENCES plans,
 title text NOT NULL, due_date date NOT NULL, priority smallint NOT NULL CHECK(priority BETWEEN 1 AND 3),
 tags text[] NOT NULL, estimated_minutes integer NOT NULL CHECK(estimated_minutes>0),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE TABLE IF NOT EXISTS execution_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), task_id uuid NOT NULL REFERENCES tasks,
 started_at timestamptz NOT NULL, ended_at timestamptz NOT NULL,
 actual_minutes integer NOT NULL CHECK(actual_minutes>0 AND actual_minutes*60=extract(epoch from ended_at-started_at)),
 blocker_reason text, category text, revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE TABLE IF NOT EXISTS task_completions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), task_id uuid NOT NULL REFERENCES tasks,
 completed_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_completion ON task_completions(task_id) WHERE revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan_id uuid NOT NULL REFERENCES plans,
 period_from date, period_to date, as_of_kst date NOT NULL, metrics jsonb NOT NULL, evidence jsonb NOT NULL,
 reflection text NOT NULL, improvement text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz
);
DO $$ BEGIN
 ALTER TABLE plans ADD CONSTRAINT review_source FOREIGN KEY(source_review_id) REFERENCES reviews(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS write_requests (
 owner_id uuid NOT NULL REFERENCES users, request_key uuid NOT NULL, payload_hash text NOT NULL, result_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,request_key)
);
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['users','sessions','observations','imports','plans','plan_versions','tasks','execution_logs','task_completions','reviews','write_requests']
 LOOP EXECUTE format('ALTER TABLE nextpage_t07.%I ENABLE ROW LEVEL SECURITY',tbl); END LOOP;
END $$;
-- Additive timer columns within the isolated T07 schema.
ALTER TABLE nextpage_t07.tasks ADD COLUMN IF NOT EXISTS timer_started_at timestamptz;
ALTER TABLE nextpage_t07.execution_logs ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
DO $$ BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_constraint WHERE conrelid='nextpage_t07.execution_logs'::regclass AND conname='execution_duration_v2'
 ) THEN
  ALTER TABLE nextpage_t07.execution_logs DROP CONSTRAINT IF EXISTS execution_logs_check;
  ALTER TABLE nextpage_t07.execution_logs ADD CONSTRAINT execution_duration_v2 CHECK (
   (source='manual' AND actual_minutes>0 AND actual_minutes*60=extract(epoch from ended_at-started_at))
   OR (source='timer' AND ended_at>=started_at AND actual_minutes=round(extract(epoch from ended_at-started_at)/60))
  );
 END IF;
END $$;
DO $$ DECLARE role_name text; BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated']
 LOOP
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
   EXECUTE format('REVOKE ALL ON SCHEMA nextpage_t07 FROM %I',role_name);
   EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA nextpage_t07 FROM %I',role_name);
  END IF;
 END LOOP;
END $$;
COMMIT;
