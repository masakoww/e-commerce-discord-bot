const { supabase } = require('../supabase');

async function getSettings(storeId) {
  const { data, error } = await supabase
    .from('guild_settings')
    .select('*')
    .eq('store_id', storeId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function upsertSettings(storeId, fields) {
  const { data: existing } = await supabase
    .from('guild_settings')
    .select('id')
    .eq('store_id', storeId)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from('guild_settings')
      .update(fields)
      .eq('store_id', storeId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('guild_settings')
    .insert({ store_id: storeId, ...fields })
    .select()
    .single();
  if (error) throw error;
  return data;
}

module.exports = { getSettings, upsertSettings };
