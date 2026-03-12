-- fix-rls.sql
ALTER TABLE dashboard_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own dashboard data" ON dashboard_users;

CREATE POLICY "Users can view their own dashboard data"
ON dashboard_users
FOR SELECT
TO authenticated
USING (auth.uid() = id);

-- Just to be safe, also allow admins (service role) to do anything
-- (Service role bypasses RLS by default, so we don't strictly need a policy for it, but it's good practice)
