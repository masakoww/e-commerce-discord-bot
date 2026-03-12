const { supabase } = require('../supabase');

async function getOrCreateStore(guildId, name) {
  const { data: existing, error: lookupErr } = await supabase
    .from('stores')
    .select('*')
    .eq('guild_id', guildId)
    .maybeSingle();

  if (lookupErr) throw lookupErr;
  if (existing) return existing;

  const { data, error } = await supabase
    .from('stores')
    .insert({ guild_id: guildId, name: name || guildId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

async function getStoreByGuild(guildId) {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('guild_id', guildId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

module.exports = { getOrCreateStore, getStoreByGuild };
