-- =========================================================
-- AUDIT LOGS: RECORD EXPORTS ([M-08], S3.4.3)
-- =========================================================
-- Each CSV export of a clinic's audit log is itself recorded as an
-- `export` entry (table_name = 'audit_logs', changes = { filters, row_count }),
-- so the clinic can see who took a copy of its history.
--
-- Only the allowed `action` values change. The append-only guard
-- (audit_logs_append_only) is untouched: exports are INSERTs.
-- =========================================================

ALTER TABLE public.audit_logs
  DROP CONSTRAINT audit_logs_action_check;

ALTER TABLE public.audit_logs
  ADD CONSTRAINT audit_logs_action_check
  CHECK (action IN ('insert', 'update', 'delete', 'context_switch', 'export'));
