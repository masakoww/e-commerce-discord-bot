const { supabase } = require('../supabase');

async function create({ storeId, code, discordUserId }) {
  const { data, error } = await supabase
    .from('affiliates')
    .insert({
      store_id: storeId,
      code: code.toUpperCase(),
      discord_user_id: discordUserId
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function findByCode(storeId, code) {
  const { data, error } = await supabase
    .from('affiliates')
    .select('*')
    .eq('store_id', storeId)
    .eq('code', code.toUpperCase())
    .eq('is_active', true)
    .single();
  if (error && error.code !== 'PGRST116') throw error;
  return data;
}

async function list(storeId) {
  const { data, error } = await supabase
    .from('affiliates')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

async function toggleActive(affiliateId) {
  const { data: existing } = await supabase
    .from('affiliates')
    .select('is_active')
    .eq('id', affiliateId)
    .single();

  const { data, error } = await supabase
    .from('affiliates')
    .update({ is_active: !existing.is_active })
    .eq('id', affiliateId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

module.exports = { create, findByCode, list, toggleActive };
