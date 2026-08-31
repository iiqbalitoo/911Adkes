-- Automatic email webhook without the Supabase Dashboard Webhooks menu.
-- Run this in Supabase SQL Editor after the email RPC migration.
-- Replace the value of v_webhook_secret before running.

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.notify_ticket_email()
RETURNS TRIGGER
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, net, pg_temp
AS $$
DECLARE
  v_webhook_secret TEXT := 'GANTI_DENGAN_WEBHOOK_SECRET_YANG_SAMA_DENGAN_EDGE_FUNCTION';
  v_function_url TEXT := 'https://gqzhxazflckgjknempdq.supabase.co/functions/v1/send-ticket-notification';
  v_payload JSONB;
BEGIN
  IF v_webhook_secret LIKE 'GANTI_DENGAN_%' THEN
    RAISE EXCEPTION 'WEBHOOK secret placeholder belum diganti.';
  END IF;

  IF TG_OP = 'UPDATE'
    AND NEW.status IS NOT DISTINCT FROM OLD.status
    AND NEW.admin_notes IS NOT DISTINCT FROM OLD.admin_notes THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_payload := jsonb_build_object(
      'type', 'INSERT',
      'table', 'tickets',
      'schema', 'public',
      'record', to_jsonb(NEW),
      'old_record', NULL
    );
  ELSE
    v_payload := jsonb_build_object(
      'type', 'UPDATE',
      'table', 'tickets',
      'schema', 'public',
      'record', to_jsonb(NEW),
      'old_record', to_jsonb(OLD)
    );
  END IF;

  PERFORM net.http_post(
    url := v_function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', v_webhook_secret
    ),
    body := v_payload
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ticket_email_notification_insert ON public.tickets;
CREATE TRIGGER ticket_email_notification_insert
AFTER INSERT ON public.tickets
FOR EACH ROW
EXECUTE FUNCTION public.notify_ticket_email();

DROP TRIGGER IF EXISTS ticket_email_notification_update ON public.tickets;
CREATE TRIGGER ticket_email_notification_update
AFTER UPDATE OF status, admin_notes ON public.tickets
FOR EACH ROW
EXECUTE FUNCTION public.notify_ticket_email();

REVOKE ALL ON FUNCTION public.notify_ticket_email() FROM PUBLIC;

-- Optional: inspect asynchronous pg_net requests after a test ticket.
-- SELECT id, url, status_code, error_msg, created
-- FROM net._http_response
-- ORDER BY created DESC
-- LIMIT 10;
