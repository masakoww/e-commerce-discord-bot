const { google } = require('googleapis');

let sheetsClient = null;

function getClient() {
  if (sheetsClient) return sheetsClient;
  
  if (!process.env.GOOGLE_SHEETS_ENABLED || process.env.GOOGLE_SHEETS_ENABLED !== 'true') {
    return null;
  }

  try {
    let auth;
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      auth = new google.auth.GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
    } else if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
      let credentials;
      try {
        credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
      } catch (e) {
        throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON. Ensure it is nicely formatted or correctly escaped.');
      }
      auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
    } else {
      throw new Error('No Google credentials provided (neither GOOGLE_APPLICATION_CREDENTIALS nor GOOGLE_SERVICE_ACCOUNT_JSON)');
    }

    sheetsClient = google.sheets({ version: 'v4', auth });
    return sheetsClient;
  } catch (err) {
    console.error('[GoogleSheetsClient] Init error:', err.message);
    return null;
  }
}

async function readSheet(range) {
  const client = getClient();
  if (!client) return [];
  
  try {
    const response = await client.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      range,
    });
    return response.data.values || [];
  } catch (err) {
    console.error(`[GoogleSheetsClient] Read error for ${range}:`, err.message);
    return [];
  }
}

async function batchUpdate(data) {
  const client = getClient();
  if (!client || !data || data.length === 0) return;

  try {
    await client.spreadsheets.values.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data,
      },
    });
  } catch (err) {
    console.error('[GoogleSheetsClient] Batch update error:', err.message);
  }
}

function safeParseBool(val) {
  if (val === undefined || val === null) return false;
  const str = val.toString().trim().toUpperCase();
  return ['TRUE', '1', 'YES', 'Y'].includes(str);
}

function safeParseNumber(val) {
  if (val === undefined || val === null || val === '') return 0;
  const num = Number(val);
  return isNaN(num) ? 0 : num;
}

function normalizeString(val) {
  if (val === undefined || val === null) return '';
  return val.toString().trim();
}

module.exports = {
  getClient,
  readSheet,
  batchUpdate,
  safeParseBool,
  safeParseNumber,
  normalizeString,
};
