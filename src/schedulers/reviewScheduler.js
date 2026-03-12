// ─────────────────────────────────────────────────────────────────
// schedulers/reviewScheduler.js — Auto-review after 7 days
// Runs hourly. If due_at <= now AND status pending:
//   75% chance → 5 stars, 25% chance → 4 stars
// Posts Vouch Card to testimonial channel, marks status = auto.
// ─────────────────────────────────────────────────────────────────

const reviewRequestRepo = require('../db/repositories/reviewRequestRepo');
const reviewRepo = require('../db/repositories/reviewRepo');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');
const { postVouchCard } = require('../interactions/reviewHandler');
const copy = require('../copy/id-ID');

const HOUR_MS = 60 * 60 * 1000;

let intervalId = null;

function start(client) {
  if (intervalId) return;

  console.log('[ReviewScheduler] Started — checking every hour.');

  // Run once immediately, then every hour
  processOverdue(client);
  intervalId = setInterval(() => processOverdue(client), HOUR_MS);
}

function stop() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    console.log('[ReviewScheduler] Stopped.');
  }
}

async function processOverdue(client) {
  try {
    const overdue = await reviewRequestRepo.getOverdue();
    if (overdue.length === 0) return;

    console.log(`[ReviewScheduler] Processing ${overdue.length} overdue review(s)...`);

    for (const req of overdue) {
      try {
        // 75% → 5 stars, 25% → 4 stars
        const rating = Math.random() < 0.75 ? 5 : 4;
        const comment = copy.templates.reviewDefaultComment;

        const updatedReq = await reviewRequestRepo.markAuto(req.id, { rating });
        if (!updatedReq) continue; // Concurrency guard: already processed

        const order = req.orders || await orderRepo.getById(req.order_id);
        const items = await orderItemRepo.listByOrder(req.order_id);
        const firstItem = items[0];

        // Insert into reviews table with vouch counter
        const { vouchNumber, duplicate } = await reviewRepo.insertReview({
          storeId: req.store_id,
          orderId: req.order_id,
          buyerId: req.user_id,
          buyerUsername: order?.discord_username || 'User',
          staffId: null,
          productName: firstItem?.product_name || 'Produk',
          variantName: firstItem?.variant_name || null,
          qty: firstItem?.qty || null,
          rating,
          comment,
          isAuto: true,
        });

        if (!duplicate) {
          await postVouchCard(client, req.store_id, {
            vouchNumber,
            buyerId: req.user_id,
            buyerUsername: order?.discord_username || 'User',
            staffId: null,
            productName: firstItem?.product_name || 'Produk',
            variantName: firstItem?.variant_name || null,
            qty: firstItem?.qty || null,
            rating,
            comment,
            isAuto: true,
          });
        }

        console.log(`[ReviewScheduler] Vouch #${vouchNumber} auto-posted for order ${order?.short_code || '???'} — ${rating}⭐`);
      } catch (e) {
        console.error(`[ReviewScheduler] Failed for review ${req.id}:`, e.message);
      }
    }
  } catch (e) {
    console.error('[ReviewScheduler] Error processing overdue reviews:', e.message);
  }
}

module.exports = { start, stop };
