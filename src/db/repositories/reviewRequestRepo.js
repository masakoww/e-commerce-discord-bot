const { supabase } = require('../supabase');

async function create({ orderId, userId, storeId, dueAt }) {
  const { data, error } = await supabase
    .from('review_requests')
    .insert({
      order_id: orderId,
      user_id: userId,
      store_id: storeId,
      status: 'pending',
      due_at: dueAt,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function getByOrderId(orderId) {
  const { data, error } = await supabase
    .from('review_requests')
    .select('*')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getOverdue() {
  const { data, error } = await supabase
    .from('review_requests')
    .select('*, orders(short_code, discord_user_id, discord_username, total_int, final_sell_int)')
    .eq('status', 'pending')
    .lte('due_at', new Date().toISOString());
  if (error) throw error;
  return data || [];
}

async function markSubmitted(orderId, { rating, message }) {
  const { data, error } = await supabase
    .from('review_requests')
    .update({
      status: 'submitted',
      rating,
      message: message || null,
      updated_at: new Date().toISOString(),
    })
    .eq('order_id', orderId)
    .eq('status', 'pending')
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function markAuto(id, { rating }) {
  const { data, error } = await supabase
    .from('review_requests')
    .update({
      status: 'auto',
      rating,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'pending') // Prevent concurrent claims
    .select()
    .maybeSingle(); // Return null instead of throwing if already claimed
  if (error) throw error;
  return data;
}

module.exports = { create, getByOrderId, getOverdue, markSubmitted, markAuto };
