-- Migration 031: pending_edits + member_permissions

-- ─── pending_edits ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pending_edits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type text NOT NULL CHECK (resource_type IN ('transaction','subscription')),
  resource_id   uuid NOT NULL,
  requested_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','rejected')),
  resolved_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at   timestamptz,
  notes         text,
  proposed_data jsonb NOT NULL,
  original_data jsonb
);

ALTER TABLE pending_edits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read pending_edits"
  ON pending_edits FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert pending_edits"
  ON pending_edits FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Admins can update pending_edits"
  ON pending_edits FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );

-- ─── member_permissions ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS member_permissions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_type text NOT NULL CHECK (resource_type IN ('transaction','subscription')),
  edit_mode     text NOT NULL CHECK (edit_mode IN ('allow','request','block')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, resource_type)
);

ALTER TABLE member_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read member_permissions"
  ON member_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can write member_permissions"
  ON member_permissions FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
  );
