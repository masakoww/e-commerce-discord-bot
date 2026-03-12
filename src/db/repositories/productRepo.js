const { supabase } = require('../supabase');

async function create({ categoryId, name, description, imageUrl, sortOrder = 0, emoji }) {
  const { data, error } = await supabase
    .from('products')
    .insert({
      category_id: categoryId,
      name,
      description: description || null,
      image_url: imageUrl || null,
      sort_order: sortOrder,
      emoji: emoji || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function listByCategory(categoryId, activeOnly = true) {
  let query = supabase
    .from('products')
    .select('*, variants(*)')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (activeOnly) query = query.eq('is_active', true);

  const { data, error } = await query;
  if (error) throw error;

  if (activeOnly && data) {
    return data.filter(p => {
      const availableVariants = (p.variants || []).filter(v => v.is_available);
      return availableVariants.length > 0;
    });
  }
  return data || [];
}

async function listByCategoryAll(categoryId) {
  const { data, error } = await supabase
    .from('products')
    .select('*, variants(*)')
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

async function getById(productId) {
  const { data, error } = await supabase
    .from('products')
    .select('*, variants(*)')
    .eq('id', productId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function update(productId, fields) {
  const allowed = {};
  if (fields.name !== undefined) allowed.name = fields.name;
  if (fields.description !== undefined) allowed.description = fields.description || null;
  if (fields.sort_order !== undefined) allowed.sort_order = fields.sort_order;
  if (fields.emoji !== undefined) allowed.emoji = fields.emoji || null;

  const { data, error } = await supabase
    .from('products')
    .update(allowed)
    .eq('id', productId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function toggleActive(productId) {
  const product = await getById(productId);
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: !product.is_active })
    .eq('id', productId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function softDelete(productId) {
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: false })
    .eq('id', productId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function hardDelete(productId) {
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', productId);
  if (error) throw error;
}

async function isUsedInOrders(productId) {
  const { data, error } = await supabase
    .from('order_items')
    .select('id')
    .eq('product_id', productId)
    .limit(1);
  if (error) throw error;
  return data && data.length > 0;
}

module.exports = {
  create, listByCategory, listByCategoryAll, getById,
  update, toggleActive, softDelete, hardDelete, isUsedInOrders,
};
