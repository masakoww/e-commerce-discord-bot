const { supabase } = require('../supabase');

async function create(storeId, name, discordChannelId, sortOrder = 0, bannerUrl = null) {
  const { data, error } = await supabase
    .from('categories')
    .insert({
      store_id: storeId,
      name,
      discord_channel_id: discordChannelId,
      sort_order: sortOrder,
      banner_url: bannerUrl || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function list(storeId, activeOnly = true) {
  let query = supabase
    .from('categories')
    .select('*')
    .eq('store_id', storeId)
    .order('sort_order', { ascending: true });

  if (activeOnly) query = query.eq('is_active', true);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function getById(categoryId) {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('id', categoryId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function update(categoryId, fields) {
  const allowed = {};
  if (fields.name !== undefined) allowed.name = fields.name;
  if (fields.banner_url !== undefined) allowed.banner_url = fields.banner_url || null;
  if (fields.sort_order !== undefined) allowed.sort_order = fields.sort_order;
  if (fields.tos_text !== undefined) allowed.tos_text = fields.tos_text || null;
  if (fields.info_text !== undefined) allowed.info_text = fields.info_text || null;
  if (fields.panel_description !== undefined) allowed.panel_description = fields.panel_description || null;
  if (fields.panel_emoji !== undefined) allowed.panel_emoji = fields.panel_emoji || null;

  const { data, error } = await supabase
    .from('categories')
    .update(allowed)
    .eq('id', categoryId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function updateChannelId(categoryId, discordChannelId, storeId) {
  let query = supabase
    .from('categories')
    .update({ discord_channel_id: discordChannelId })
    .eq('id', categoryId);
  if (storeId) query = query.eq('store_id', storeId);
  const { data, error } = await query.select().maybeSingle();
  if (error) throw error;
  return data; // null if 0 rows matched
}

async function updatePanelMessageId(categoryId, messageId) {
  const { data, error } = await supabase
    .from('categories')
    .update({ panel_message_id: messageId })
    .eq('id', categoryId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function toggleActive(categoryId) {
  const cat = await getById(categoryId);
  const { data, error } = await supabase
    .from('categories')
    .update({ is_active: !cat.is_active })
    .eq('id', categoryId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function softDelete(categoryId) {
  const { data, error } = await supabase
    .from('categories')
    .update({ is_active: false })
    .eq('id', categoryId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function hardDelete(categoryId) {
  const { error } = await supabase
    .from('categories')
    .delete()
    .eq('id', categoryId);
  if (error) throw error;
}

async function isUsedInOrders(categoryId) {
  const { data: products } = await supabase
    .from('products')
    .select('id')
    .eq('category_id', categoryId);

  if (!products || products.length === 0) return false;

  const productIds = products.map(p => p.id);
  const { data: items } = await supabase
    .from('order_items')
    .select('id')
    .in('product_id', productIds)
    .limit(1);

  return items && items.length > 0;
}

module.exports = {
  create, list, getById, update, updateChannelId,
  updatePanelMessageId, toggleActive, softDelete,
  hardDelete, isUsedInOrders,
};
