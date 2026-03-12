const { supabase } = require('../supabase');

async function create({ productId, name, priceInt, sortOrder = 0 }) {
  const { data, error } = await supabase
    .from('variants')
    .insert({
      product_id: productId,
      name,
      price_int: priceInt,
      sort_order: sortOrder
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function listByProduct(productId, availableOnly = true) {
  let query = supabase
    .from('variants')
    .select('*')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true });

  if (availableOnly) query = query.eq('is_available', true);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function getById(variantId) {
  const { data, error } = await supabase
    .from('variants')
    .select('*')
    .eq('id', variantId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function update(variantId, fields) {
  const allowed = {};
  if (fields.name !== undefined) allowed.name = fields.name;
  if (fields.price_int !== undefined) allowed.price_int = fields.price_int;
  if (fields.sort_order !== undefined) allowed.sort_order = fields.sort_order;

  const { data, error } = await supabase
    .from('variants')
    .update(allowed)
    .eq('id', variantId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function toggleAvailable(variantId) {
  const variant = await getById(variantId);
  const { data, error } = await supabase
    .from('variants')
    .update({ is_available: !variant.is_available })
    .eq('id', variantId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function softDelete(variantId) {
  const { data, error } = await supabase
    .from('variants')
    .update({ is_available: false })
    .eq('id', variantId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function hardDelete(variantId) {
  const { error } = await supabase
    .from('variants')
    .delete()
    .eq('id', variantId);
  if (error) throw error;
}

async function countByProduct(productId) {
  const { data, error } = await supabase
    .from('variants')
    .select('id')
    .eq('product_id', productId);
  if (error) throw error;
  return (data || []).length;
}

async function isUsedInOrders(variantId) {
  const { data, error } = await supabase
    .from('order_items')
    .select('id')
    .eq('variant_id', variantId)
    .limit(1);
  if (error) throw error;
  return data && data.length > 0;
}

module.exports = {
  create, listByProduct, getById, update,
  toggleAvailable, softDelete, hardDelete,
  countByProduct, isUsedInOrders,
};
