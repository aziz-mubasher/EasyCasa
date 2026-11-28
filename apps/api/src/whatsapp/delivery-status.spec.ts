import { describe, expect, it } from 'vitest';

import { promoteDeliveryStatus } from './delivery-status';

describe('promoteDeliveryStatus', () => {
  it('moves sent to delivered and then to read', () => {
    expect(promoteDeliveryStatus('sent', 'delivered')).toBe('delivered');
    expect(promoteDeliveryStatus('delivered', 'read')).toBe('read');
    expect(promoteDeliveryStatus(null, 'read')).toBe('read');
  });

  it('does not downgrade a seen or delivered receipt', () => {
    expect(promoteDeliveryStatus('read', 'delivered')).toBeNull();
    expect(promoteDeliveryStatus('read', 'sent')).toBeNull();
    expect(promoteDeliveryStatus('delivered', 'sent')).toBeNull();
    expect(promoteDeliveryStatus('delivered', 'delivered')).toBeNull();
  });

  it('records failure only before a delivery receipt', () => {
    expect(promoteDeliveryStatus('sent', 'failed')).toBe('failed');
    expect(promoteDeliveryStatus('delivered', 'failed')).toBeNull();
    expect(promoteDeliveryStatus('read', 'failed')).toBeNull();
  });

  it('ignores unknown statuses', () => {
    expect(promoteDeliveryStatus('sent', 'queued')).toBeNull();
  });
});
