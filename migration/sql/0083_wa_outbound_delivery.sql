-- WhatsApp delivery receipts for operator outbound bubbles (sent → delivered → read).

ALTER TABLE wa_thread_outbound
  ADD COLUMN IF NOT EXISTS delivery_status text NOT NULL DEFAULT 'sent';

ALTER TABLE wa_thread_outbound
  DROP CONSTRAINT IF EXISTS wa_thread_outbound_delivery_status_check;

ALTER TABLE wa_thread_outbound
  ADD CONSTRAINT wa_thread_outbound_delivery_status_check
  CHECK (delivery_status IN ('sent', 'delivered', 'read', 'failed'));

COMMENT ON COLUMN wa_thread_outbound.delivery_status IS
  'Meta status webhook: sent, delivered, read, or failed. Never downgraded.';
