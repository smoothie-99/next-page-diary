BEGIN;
CREATE SCHEMA IF NOT EXISTS nextpage;
SET LOCAL search_path = nextpage;
REVOKE ALL ON SCHEMA nextpage FROM PUBLIC;

CREATE TABLE IF NOT EXISTS plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_review_id uuid UNIQUE, applied_improvement text,
 created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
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
 request_key uuid PRIMARY KEY, payload_hash text NOT NULL, result_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['plans','plan_versions','tasks','execution_logs','task_completions','reviews','write_requests']
 LOOP EXECUTE format('ALTER TABLE nextpage.%I ENABLE ROW LEVEL SECURITY',tbl); END LOOP;
END $$;
-- Additive migration for existing v2 databases. The old API can still write manual logs.
ALTER TABLE nextpage.tasks ADD COLUMN IF NOT EXISTS timer_started_at timestamptz;
ALTER TABLE nextpage.execution_logs ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
DO $$ BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_constraint WHERE conrelid='nextpage.execution_logs'::regclass AND conname='execution_duration_v2'
 ) THEN
  ALTER TABLE nextpage.execution_logs DROP CONSTRAINT IF EXISTS execution_logs_check;
  ALTER TABLE nextpage.execution_logs ADD CONSTRAINT execution_duration_v2 CHECK (
   (source='manual' AND actual_minutes>0 AND actual_minutes*60=extract(epoch from ended_at-started_at))
   OR (source='timer' AND ended_at>=started_at AND actual_minutes=round(extract(epoch from ended_at-started_at)/60))
  );
 END IF;
END $$;
COMMIT;
