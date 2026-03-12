-- migrations/012_create_category_command.sql
-- Phase 2: Allow 'create_category' as a dashboard_commands command type.
-- This lets the dashboard enqueue category creation for the bot
-- to handle (create Discord channel, update DB, rebuild panel).

ALTER TABLE dashboard_commands DROP CONSTRAINT IF EXISTS dashboard_commands_command_check;

ALTER TABLE dashboard_commands ADD CONSTRAINT dashboard_commands_command_check
  CHECK (command IN ('rebuild_panels', 'publish_announcement', 'create_category'));

