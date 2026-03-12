const { supabase } = require('../supabase');

async function upsert({ storeId, panelType, refId, channelId, messageId }) {
  const { data: existing } = await supabase
    .from('panel_registry')
    .select('id')
    .eq('store_id', storeId)
    .eq('panel_type', panelType)
    .eq('ref_id', refId || '')
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from('panel_registry')
      .update({ channel_id: channelId, message_id: messageId })
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('panel_registry')
    .insert({
      store_id: storeId,
      panel_type: panelType,
      ref_id: refId || null,
      channel_id: channelId,
      message_id: messageId
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function getByRef(storeId, panelType, refId) {
  const query = supabase
    .from('panel_registry')
    .select('*')
    .eq('store_id', storeId)
    .eq('panel_type', panelType);

  if (refId) query.eq('ref_id', refId);

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

async function getByType(storeId, panelType) {
  const { data, error } = await supabase
    .from('panel_registry')
    .select('*')
    .eq('store_id', storeId)
    .eq('panel_type', panelType);
  if (error) throw error;
  return data || [];
}

async function deleteByRef(storeId, panelType, refId) {
  const { error } = await supabase
    .from('panel_registry')
    .delete()
    .eq('store_id', storeId)
    .eq('panel_type', panelType)
    .eq('ref_id', refId);
  if (error) throw error;
}

module.exports = { upsert, getByRef, getByType, deleteByRef };
