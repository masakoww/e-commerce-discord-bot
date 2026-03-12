// ─────────────────────────────────────────────────────────────────
// core/payment.service.js — Payment abstraction scaffold (Phase 3)
// Provides a unified interface for future payment gateways.
// Currently a no-op stub — implement when integrating a provider.
// ─────────────────────────────────────────────────────────────────

/**
 * Create a payment invoice.
 * @param {string} orderId
 * @param {number} amountInt  Amount in smallest unit (Rp integer)
 * @param {string} method     Payment method identifier
 * @returns {{ invoiceId: string, payUrl: string|null, expiresAt: Date }}
 */
async function createInvoice(orderId, amountInt, method) {
  // TODO: Integrate with payment gateway (e.g., Midtrans, Xendit)
  console.warn('[Payment] createInvoice called but no gateway configured');
  return {
    invoiceId: `INV-${orderId.substring(0, 8)}`,
    payUrl: null,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  };
}

/**
 * Check payment status.
 * @param {string} invoiceId
 * @returns {{ status: 'pending'|'paid'|'expired'|'cancelled', paidAt: Date|null }}
 */
async function verifyPayment(invoiceId) {
  console.warn('[Payment] verifyPayment called but no gateway configured');
  return { status: 'pending', paidAt: null };
}

/**
 * Mark an order as paid. Idempotent — checks if already paid.
 * @param {string} orderId
 * @param {string} invoiceId
 */
async function markPaid(orderId, invoiceId) {
  console.warn('[Payment] markPaid called but no gateway configured');
  // TODO: Update order status, log payment, notify staff
}

/**
 * Cancel an unpaid invoice.
 * @param {string} invoiceId
 */
async function cancelInvoice(invoiceId) {
  console.warn('[Payment] cancelInvoice called but no gateway configured');
}

module.exports = { createInvoice, verifyPayment, markPaid, cancelInvoice };
