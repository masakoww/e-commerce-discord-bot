-- migrations/010_dashboard_users_permissions.sql
-- Grant read access to the authenticated and anon roles so the middleware and client can actually see the rows

GRANT SELECT ON dashboard_users TO anon;
GRANT SELECT ON dashboard_users TO authenticated;

-- Also allow them to read the audit logs safely? No, audit logs are read only by service role / owner
-- But let's enable RLS and strictly limit to their own row for extreme safety

ALTER TABLE dashboard_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own dashboard data" ON dashboard_users;
CREATE POLICY "Users can view their own dashboard data"
ON dashboard_users
FOR SELECT
TO authenticated
USING (auth.uid() = id);

-- Just forcefully grant usage incase the seq is locked
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
