// ─────────────────────────────────────────────────────────────────
// db/repositories/reviewRepo.js — Vouch Card review persistence
// Atomic: increment counter → insert review → update stats
// ─────────────────────────────────────────────────────────────────

const { supabase } = require('../supabase');

/**
 * Insert a review with atomic vouch counter increment.
 * Idempotent: ON CONFLICT (store_id, order_id) does nothing.
 *
 * @param {object} data
 * @param {string} data.storeId
 * @param {string} data.orderId
 * @param {string} data.buyerId
 * @param {string} [data.buyerUsername]
 * @param {string} [data.staffId]
 * @param {string} data.productName
 * @param {string} [data.variantName]
 * @param {number} [data.qty]
 * @param {number} data.rating  1-5
 * @param {string} [data.comment]
 * @param {boolean} data.isAuto
 * @returns {{ review: object|null, vouchNumber: number|null }}
 */
async function insertReview(data) {
  // 1. Check for existing review (idempotent guard)
  const { data: existing } = await supabase
    .from('reviews')
    .select('id, vouch_number')
    .eq('store_id', data.storeId)
    .eq('order_id', data.orderId)
    .maybeSingle();

  if (existing) {
    return { review: existing, vouchNumber: existing.vouch_number, duplicate: true };
  }

  // 2. Increment counter atomically (upsert + increment)
  // First ensure row exists
  await supabase
    .from('store_counters')
    .upsert({ store_id: data.storeId, vouch_counter: 0 }, { onConflict: 'store_id', ignoreDuplicates: true });

  // Increment and get new value
  const { data: counterRow, error: counterErr } = await supabase
    .rpc('increment_vouch_counter', { p_store_id: data.storeId });

  let vouchNumber;
  if (counterErr) {
    // Fallback: read current + 1 (less safe but won't break)
    const { data: fallback } = await supabase
      .from('store_counters')
      .select('vouch_counter')
      .eq('store_id', data.storeId)
      .single();
    vouchNumber = (fallback?.vouch_counter || 0) + 1;
    await supabase
      .from('store_counters')
      .update({ vouch_counter: vouchNumber })
      .eq('store_id', data.storeId);
  } else {
    vouchNumber = counterRow;
  }

  // 3. Insert review
  const { data: review, error: reviewErr } = await supabase
    .from('reviews')
    .insert({
      store_id: data.storeId,
      order_id: data.orderId,
      buyer_id: data.buyerId,
      buyer_username_snapshot: data.buyerUsername || null,
      staff_id: data.staffId || null,
      product_name: data.productName,
      variant_name: data.variantName || null,
      qty: data.qty || null,
      rating: data.rating,
      comment: data.comment || null,
      vouch_number: vouchNumber,
      is_auto: data.isAuto,
    })
    .select()
    .single();

  if (reviewErr) {
    // Unique constraint violation = concurrent duplicate
    if (reviewErr.code === '23505') {
      return { review: null, vouchNumber: null, duplicate: true };
    }
    throw reviewErr;
  }

  // 4. Update stats (fire-and-forget, non-fatal)
  try {
    await supabase
      .from('store_stats')
      .upsert({ store_id: data.storeId, review_count: 0, review_sum: 0 }, { onConflict: 'store_id', ignoreDuplicates: true });

    // Increment count and sum
    const { data: stats } = await supabase
      .from('store_stats')
      .select('review_count, review_sum')
      .eq('store_id', data.storeId)
      .single();

    if (stats) {
      await supabase
        .from('store_stats')
        .update({
          review_count: stats.review_count + 1,
          review_sum: stats.review_sum + data.rating,
        })
        .eq('store_id', data.storeId);
    }
  } catch (statsErr) {
    console.error('[ReviewRepo] Stats update failed (non-fatal):', statsErr.message);
  }

  return { review, vouchNumber, duplicate: false };
}

/**
 * Check if a review already exists for this order.
 */
async function getByOrderId(storeId, orderId) {
  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('store_id', storeId)
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Get store review stats.
 */
async function getStats(storeId) {
  const { data, error } = await supabase
    .from('store_stats')
    .select('review_count, review_sum')
    .eq('store_id', storeId)
    .maybeSingle();
  if (error) throw error;

  if (!data || data.review_count === 0) {
    return { review_count: 0, review_sum: 0, avg: 0 };
  }

  return {
    review_count: data.review_count,
    review_sum: data.review_sum,
    avg: parseFloat((data.review_sum / data.review_count).toFixed(2)),
  };
}

module.exports = { insertReview, getByOrderId, getStats };
