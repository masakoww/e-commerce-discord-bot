const { supabase } = require('../supabase');

async function addItem({ orderId, productId, variantId, productName, variantName, qty, unitPriceInt, note }) {
  const { data, error } = await supabase
    .from('order_items')
    .insert({
      order_id: orderId,
      product_id: productId,
      variant_id: variantId,
      product_name: productName,
      variant_name: variantName,
      qty,
      unit_price_int: unitPriceInt,
      note: note || null
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function listByOrder(orderId) {
  const { data, error } = await supabase
    .from('order_items')
    .select('*')
    .eq('order_id', orderId)
    .order('id', { ascending: true });
  if (error) throw error;
  return data || [];
}

async function getById(itemId) {
  const { data, error } = await supabase
    .from('order_items')
    .select('*')
    .eq('id', itemId)
    .single();
  if (error) throw error;
  return data;
}

async function updateQty(itemId, qty) {
  const { data, error } = await supabase
    .from('order_items')
    .update({ qty })
    .eq('id', itemId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function overridePrice(itemId, overridePriceInt) {
  const { data, error } = await supabase
    .from('order_items')
    .update({ override_unit_price_int: overridePriceInt })
    .eq('id', itemId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function removeItem(itemId) {
  const { error } = await supabase
    .from('order_items')
    .delete()
    .eq('id', itemId);
  if (error) throw error;
}

module.exports = { addItem, listByOrder, getById, updateQty, overridePrice, removeItem };
