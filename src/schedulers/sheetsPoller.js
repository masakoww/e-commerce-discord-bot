const { supabase } = require('../db/supabase');
const sheetsClient = require('../integrations/googleSheetsClient');
const { randomUUID } = require('crypto');

let pollTimer = null;
let discordClient = null;
let storeId = null;

async function pollSheets() {
  if (!sheetsClient.getClient()) return;

  console.log('[SheetsPoller] Starting catalog sync...');
  let changesMade = false;

  try {
    const productsData = await sheetsClient.readSheet('products!A2:H');
    const variantsData = await sheetsClient.readSheet('variants!A2:H');
    
    // Read current state for diffing
    const { data: dbCategories } = await supabase.from('categories').select('id, store_id').eq('store_id', storeId);
    const validCatIds = new Set((dbCategories || []).map(c => c.id));
    const catIdArray = Array.from(validCatIds);

    const { data: dbProducts } = await supabase.from('products').select('*').in('category_id', catIdArray.length > 0 ? catIdArray : ['__none__']);
    const dbProdMap = new Map((dbProducts || []).map(p => [p.id, p]));
    const prodIdArray = Array.from(dbProdMap.keys());

    const { data: dbVariants } = await supabase.from('variants').select('*').in('product_id', prodIdArray.length > 0 ? prodIdArray : ['__none__']);
    const dbVarMap = new Map((dbVariants || []).map(v => [v.id, v]));

    // ── Handle Products ──
    const productUpdates = [];
    const dbProductUpserts = [];
    const validProductIds = new Set();
    // Also collect sheet product IDs for variant validation
    const sheetProductIds = new Set();
    
    for (let i = 0; i < productsData.length; i++) {
      const row = productsData[i];
      let [pId, pName, cId, desc, enabledStr, sortOrderStr, updatedAt, syncErr] = row;
      const rowIndex = i + 2; 
      
      let errorMsg = '';
      
      // Allow format: "Category Name - a35f5b08..." (dropdown value)
      const extractedCid = cId ? cId.split(' - ').pop().trim() : '';

      if (!pName || !extractedCid) errorMsg = 'Missing name or category_id';
      else if (!validCatIds.has(extractedCid)) errorMsg = `Invalid category_id: ${extractedCid}`;

      if (errorMsg) {
         productUpdates.push({ range: `products!H${rowIndex}`, values: [[errorMsg]] });
         continue;
      }
      
      let newIdReq = false;
      if (!pId || pId.trim() === '') {
        pId = randomUUID();
        newIdReq = true;
        productUpdates.push({ range: `products!A${rowIndex}`, values: [[pId]] });
      }
      
      validProductIds.add(pId);
      sheetProductIds.add(pId);

      const is_active = sheetsClient.safeParseBool(enabledStr);
      const sort_order = sheetsClient.safeParseNumber(sortOrderStr);
      const name = sheetsClient.normalizeString(pName);
      const description = sheetsClient.normalizeString(desc) || null;

      const existing = dbProdMap.get(pId);
      const needsUpdate = !existing || 
        existing.name !== name || 
        existing.category_id !== extractedCid || 
        existing.description !== description || 
        existing.is_active !== is_active || 
        existing.sort_order !== sort_order;

      if (needsUpdate) {
        dbProductUpserts.push({
          id: pId,
          category_id: extractedCid,
          name,
          description,
          is_active,
          sort_order,
        });
      }
      
      // Clear error column on success
      if (syncErr) {
        productUpdates.push({ range: `products!H${rowIndex}`, values: [['']] });
      }
    }

    if (dbProductUpserts.length > 0) {
      const { error } = await supabase.from('products').upsert(dbProductUpserts, { onConflict: 'id' });
      if (error) console.error('[SheetsPoller] Products DB Upsert Error:', error);
      else changesMade = true;
    }

    // ── Handle Variants ──
    const variantUpdates = [];
    const dbVariantUpserts = [];
    
    for (let i = 0; i < variantsData.length; i++) {
      const row = variantsData[i];
      let [vId, vName, pId, priceStr, enabledStr, sortOrderStr, updatedAt, syncErr] = row;
      const rowIndex = i + 2;
      
      let errorMsg = '';

      // Allow format: "Product Name - a35f5b08..." (dropdown value)
      const extractedPid = pId ? pId.split(' - ').pop().trim() : '';

      if (!vName || !extractedPid) {
        errorMsg = 'Missing name or product_id';
      } else if (!sheetProductIds.has(extractedPid) && !dbProdMap.has(extractedPid)) {
        errorMsg = `Invalid product_id: ${extractedPid}`;
      }
      
      // Validate price is actually a number (raw input check)
      const rawPrice = (priceStr ?? '').toString().trim();
      if (!errorMsg && (rawPrice === '' || isNaN(Number(rawPrice)))) {
        errorMsg = `Invalid price: "${priceStr}"`;
      }

      if (errorMsg) {
         variantUpdates.push({ range: `variants!H${rowIndex}`, values: [[errorMsg]] });
         continue;
      }

      const price = Number(rawPrice);

      let newIdReq = false;
      if (!vId || vId.trim() === '') {
        vId = randomUUID();
        newIdReq = true;
        variantUpdates.push({ range: `variants!A${rowIndex}`, values: [[vId]] });
      }
      
      const is_available = sheetsClient.safeParseBool(enabledStr);
      const sort_order = sheetsClient.safeParseNumber(sortOrderStr);
      const name = sheetsClient.normalizeString(vName);

      const existing = dbVarMap.get(vId);
      const needsUpdate = !existing || 
        existing.name !== name || 
        existing.product_id !== extractedPid || 
        existing.price_int !== price || 
        existing.is_available !== is_available || 
        existing.sort_order !== sort_order;

      if (needsUpdate) {
        dbVariantUpserts.push({
          id: vId,
          product_id: extractedPid,
          name,
          price_int: price,
          is_available,
          sort_order,
        });
      }
      
      // Clear error column on success
      if (syncErr) {
        variantUpdates.push({ range: `variants!H${rowIndex}`, values: [['']] });
      }
    }

    if (dbVariantUpserts.length > 0) {
      const { error } = await supabase.from('variants').upsert(dbVariantUpserts, { onConflict: 'id' });
      if (error) console.error('[SheetsPoller] Variants DB Upsert Error:', error);
      else changesMade = true; 
    }

    // ── Apply Sheet Write-Backs (batch) ──
    const allUpdates = [...productUpdates, ...variantUpdates];
    if (allUpdates.length > 0) {
      await sheetsClient.batchUpdate(allUpdates);
    }

    if (changesMade) {
      console.log('[SheetsPoller] Changes detected, queuing panel rebuild');
      await supabase.from('dashboard_commands').insert({
        store_id: storeId,
        command: 'rebuild_panels',
        payload: { source: 'sheets_poller' },
        requested_by: 'sheets_bot',
        nonce: randomUUID()
      });
    } else {
      console.log('[SheetsPoller] Sync complete. No changes detected.');
    }

  } catch (err) {
    console.error('[SheetsPoller] Sync failed:', err.message);
  }
}

function start(client, resolvedStoreId) {
  discordClient = client;
  storeId = resolvedStoreId;

  const enabled = process.env.GOOGLE_SHEETS_ENABLED === 'true';
  if (!enabled) {
    console.log('[SheetsPoller] Disabled via GOOGLE_SHEETS_ENABLED');
    return;
  }

  if (!process.env.GOOGLE_SHEETS_ID) {
    console.error('[SheetsPoller] GOOGLE_SHEETS_ID is missing. Disabling scheduler.');
    return;
  }
  
  if (!sheetsClient.getClient()) {
    console.error('[SheetsPoller] Credentials failed to load. Will not poll.');
    return;
  }

  const pollMins = parseInt(process.env.GOOGLE_SHEETS_POLL_MINUTES || '5', 10);
  const ms = pollMins * 60 * 1000;
  
  console.log(`[SheetsPoller] Started (polling every ${pollMins}m)`);
  
  pollTimer = setInterval(() => {
    pollSheets();
  }, ms);
  
  setTimeout(() => pollSheets(), 5000);
}

function stop() {
  if (pollTimer) clearInterval(pollTimer);
}

module.exports = { start, stop, pollSheets };
