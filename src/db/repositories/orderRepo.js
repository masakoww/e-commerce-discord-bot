const { supabase } = require('../supabase');
const { generateShortCode } = require('../../utils/shortCode');

// ── safeUpdate — replaces .single() on UPDATE to avoid PGRST116 ──
// Supabase .single() on UPDATE throws PGRST116 if no rows match the filter.
// .maybeSingle() returns null instead, which we convert to a clear error.
async function safeUpdate(query, label) {
  const { data, error } = await query.select().maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`[orderRepo] ${label}: row not found or already deleted`);
  return data;
}

async function create({ storeId, discordUserId, discordUsername, ticketChannelId, type, status, paymentMethod }) {
  const shortCode = generateShortCode();

  // INSERT always returns 1 row on success — .single() is safe here.
  const row = {
    store_id: storeId,
    discord_user_id: discordUserId,
    discord_username: discordUsername,
    ticket_channel_id: ticketChannelId || null,
    short_code: shortCode,
    status: status || 'pending',
  };
  if (type) row.type = type;
  if (paymentMethod) row.payment_method = paymentMethod;

  const { data, error } = await supabase
    .from('orders')
    .insert(row)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function getById(orderId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getByShortCode(shortCode) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('short_code', shortCode.toUpperCase())
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getByTicketChannel(channelId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('ticket_channel_id', channelId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getByUserId(discordUserId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('discord_user_id', discordUserId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

async function getPendingByUserAndStore(discordUserId, storeId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('discord_user_id', discordUserId)
    .eq('store_id', storeId)
    .eq('status', 'pending');
  if (error) throw error;
  return data || [];
}

async function updateStatus(orderId, status) {
  const updates = { status };
  if (status === 'completed') updates.completed_at = new Date().toISOString();

  return safeUpdate(
    supabase.from('orders').update(updates).eq('id', orderId),
    `updateStatus(${orderId}, ${status})`
  );
}

async function updateMessageIds(orderId, { summaryMessageId, controlPanelMessageId }) {
  const updates = {};
  if (summaryMessageId)     updates.summary_message_id       = summaryMessageId;
  if (controlPanelMessageId) updates.control_panel_message_id = controlPanelMessageId;

  if (Object.keys(updates).length === 0) return null;

  return safeUpdate(
    supabase.from('orders').update(updates).eq('id', orderId),
    `updateMessageIds(${orderId})`
  );
}

async function recalcTotal(orderId) {
  const { data: items, error: itemsError } = await supabase
    .from('order_items')
    .select('*')
    .eq('order_id', orderId);
  if (itemsError) throw itemsError;

  const total = (items || []).reduce((sum, item) => {
    const price = item.override_unit_price_int !== null
      ? item.override_unit_price_int
      : item.unit_price_int;
    return sum + (price * item.qty);
  }, 0);

  return safeUpdate(
    supabase.from('orders').update({ total_int: total }).eq('id', orderId),
    `recalcTotal(${orderId})`
  );
}

async function existsByNonce(nonce) {
  const { data, error } = await supabase
    .from('orders')
    .select('id')
    .eq('id', nonce)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function updateFinancials(orderId, { costInt, finalSellInt }) {
  const profitInt = finalSellInt - costInt;
  return safeUpdate(
    supabase.from('orders').update({
      cost_int: costInt,
      final_sell_int: finalSellInt,
      profit_int: profitInt,
    }).eq('id', orderId),
    `updateFinancials(${orderId})`
  );
}

async function getCompletedBetween(startISO, endISO) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('status', 'completed')
    .gte('completed_at', startISO)
    .lte('completed_at', endISO);
  if (error) throw error;
  return data || [];
}

async function getDistinctBuyers(storeId) {
  const { data, error } = await supabase
    .from('orders')
    .select('discord_user_id')
    .eq('store_id', storeId)
    .not('discord_user_id', 'is', null);
  if (error) throw error;
  return [...new Set((data || []).map(r => r.discord_user_id))];
}

module.exports = {
  create, getById, getByShortCode, getByTicketChannel,
  getByUserId, getPendingByUserAndStore, updateStatus,
  updateMessageIds, recalcTotal, existsByNonce, updateFinancials,
  getCompletedBetween, getDistinctBuyers
};
