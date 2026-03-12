// ─────────────────────────────────────────────────────────────────
// services/googleSheets.js — Append completed order rows
// Reads GOOGLE_SHEETS_ID and GOOGLE_SERVICE_ACCOUNT_JSON from env.
// Never commits credentials — JSON is parsed from env var at runtime.
// ─────────────────────────────────────────────────────────────────

const { google } = require('googleapis');
const moment = require('moment-timezone');

const TZ = 'Asia/Jakarta';

let sheetsClient = null;

function getAuth() {
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!json) return null;

  try {
    const creds = JSON.parse(json);
    return new google.auth.GoogleAuth({
      credentials: creds,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  } catch (e) {
    console.error('[GoogleSheets] Failed to parse service account JSON:', e.message);
    return null;
  }
}

async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;

  const auth = getAuth();
  if (!auth) return null;

  sheetsClient = google.sheets({ version: 'v4', auth });
  return sheetsClient;
}

/**
 * Append a completed order to the Google Sheet.
 *
 * Column layout (A–J, 10 columns):
 *   A  Order ID
 *   B  Tanggal Selesai (WIB, DD/MM/YYYY HH:mm)
 *   C  Pembeli (username + discord_user_id)
 *   D  Produk (product_name — variant_name, comma-separated)
 *   E  Qty (total across all items)
 *   F  Modal / HPP (integer, IDR)
 *   G  Harga Jual Final (integer, IDR)
 *   H  Profit (integer, IDR — may be negative)
 *   I  Margin % (profit / modal * 100, rounded 1 dp; "∞" if modal = 0)
 *   J  Staff (username + discord_user_id)
 *
 * profitInt MUST be sourced from the DB field order.profit_int at call-site
 * to guarantee Sheets == Supabase. Never pass a locally-calculated stale value.
 */
async function appendCompletedOrder({ order, items, costInt, finalSellInt, profitInt, staffUsername, staffId }) {
  const sheetId = process.env.GOOGLE_SHEETS_ID;
  if (!sheetId) return; // silently skip if not configured

  const sheets = await getSheetsClient();
  if (!sheets) return;

  // Guard: validate required numeric fields before appending
  if (typeof costInt !== 'number' || typeof finalSellInt !== 'number' || typeof profitInt !== 'number') {
    console.error('[GoogleSheets] Skipping append — financials are not numbers:', { costInt, finalSellInt, profitInt });
    return;
  }

  const completedDate = moment(order.completed_at || new Date()).tz(TZ).format('DD/MM/YYYY HH:mm');

  const productSummary = (items || []).map(item =>
    `${item.product_name} — ${item.variant_name}`
  ).join(', ') || '(no items)';

  const totalQty = (items || []).reduce((sum, item) => sum + item.qty, 0);

  const marginPct = costInt > 0
    ? `${((profitInt / costInt) * 100).toFixed(1)}%`
    : '∞';

  const row = [
    order.short_code,                                            // A: Order ID
    completedDate,                                               // B: Tanggal Selesai
    `${order.discord_username} (${order.discord_user_id})`,     // C: Pembeli
    productSummary,                                              // D: Produk
    totalQty,                                                    // E: Qty
    costInt,                                                     // F: Modal (HPP)
    finalSellInt,                                                // G: Harga Jual Final
    profitInt,                                                   // H: Profit
    marginPct,                                                   // I: Margin %
    `${staffUsername} (${staffId})`,                             // J: Staff
  ];

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: 'Sheet1!A:J',              // 10 columns (A–J)
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [row] },
    });
    console.log(`[GoogleSheets] Row appended for order ${order.short_code} (profit: ${profitInt >= 0 ? '+' : ''}${profitInt}, margin: ${marginPct})`);
  } catch (e) {
    console.error(`[GoogleSheets] Failed to append row for ${order.short_code}:`, e.message);
  }
}

module.exports = { appendCompletedOrder };
