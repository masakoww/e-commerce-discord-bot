const { AttachmentBuilder } = require('discord.js');
const { formatRp } = require('../utils/formatPrice');

async function generateTranscript(channel, order, items) {
  let messages = [];
  let lastId;

  while (true) {
    const options = { limit: 100 };
    if (lastId) options.before = lastId;

    const fetched = await channel.messages.fetch(options);
    if (fetched.size === 0) break;

    messages.push(...fetched.values());
    lastId = fetched.last().id;

    if (fetched.size < 100) break;
  }

  messages.reverse();

  const html = buildTranscriptHtml(order, items, messages);
  const buffer = Buffer.from(html, 'utf-8');

  return new AttachmentBuilder(buffer, {
    name: `transcript-${order.short_code}.html`
  });
}

function buildTranscriptHtml(order, items, messages) {
  const itemRows = items.map(item => {
    const price = item.override_unit_price_int !== null ? item.override_unit_price_int : item.unit_price_int;
    return `
      <tr>
        <td>${escapeHtml(item.product_name)}</td>
        <td>${escapeHtml(item.variant_name)}</td>
        <td>${item.qty}</td>
        <td>${formatRp(price)}</td>
        <td>${formatRp(price * item.qty)}</td>
      </tr>`;
  }).join('');

  const messageRows = messages.map(msg => {
    const time = new Date(msg.createdTimestamp).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
    const author = msg.author ? `${escapeHtml(msg.author.username)}` : 'Unknown';
    const isBot = msg.author?.bot ? ' <span class="bot-tag">BOT</span>' : '';
    let content = escapeHtml(msg.content || '');

    if (msg.embeds.length > 0) {
      content += msg.embeds.map(e => {
        let embedHtml = '<div class="embed">';
        if (e.title) embedHtml += `<div class="embed-title">${escapeHtml(e.title)}</div>`;
        if (e.description) embedHtml += `<div class="embed-desc">${escapeHtml(e.description)}</div>`;
        embedHtml += '</div>';
        return embedHtml;
      }).join('');
    }

    if (msg.attachments.size > 0) {
      content += [...msg.attachments.values()].map(a =>
        `<div class="attachment">📎 <a href="${a.url}">${escapeHtml(a.name)}</a></div>`
      ).join('');
    }

    return `
      <div class="message">
        <div class="message-header">
          <span class="author">${author}${isBot}</span>
          <span class="time">${time}</span>
        </div>
        <div class="message-content">${content || '<em>empty</em>'}</div>
      </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Transcript — ${escapeHtml(order.short_code)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #36393f; color: #dcddde; padding: 20px; }
    .header { background: #2f3136; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
    .header h1 { color: #fff; font-size: 1.4em; margin-bottom: 10px; }
    .header .info { color: #b9bbbe; font-size: 0.9em; }
    table { width: 100%; border-collapse: collapse; margin: 15px 0; }
    th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid #40444b; }
    th { background: #2f3136; color: #fff; }
    .total-row { font-weight: bold; color: #43b581; }
    .messages { margin-top: 20px; }
    .message { padding: 8px 16px; border-radius: 4px; }
    .message:hover { background: #32353b; }
    .message-header { display: flex; gap: 10px; align-items: baseline; margin-bottom: 4px; }
    .author { font-weight: 600; color: #fff; }
    .bot-tag { background: #5865f2; color: #fff; font-size: 0.7em; padding: 1px 4px; border-radius: 3px; }
    .time { color: #72767d; font-size: 0.75em; }
    .message-content { color: #dcddde; white-space: pre-wrap; word-break: break-word; }
    .embed { background: #2f3136; border-left: 4px solid #5865f2; padding: 8px 12px; margin: 4px 0; border-radius: 4px; }
    .embed-title { font-weight: 600; color: #fff; margin-bottom: 4px; }
    .embed-desc { color: #b9bbbe; font-size: 0.9em; }
    .attachment { margin: 4px 0; color: #00aff4; }
    .attachment a { color: #00aff4; }
    .footer { margin-top: 30px; text-align: center; color: #72767d; font-size: 0.8em; }
  </style>
</head>
<body>
  <div class="header">
    <h1>📋 Transcript — ${escapeHtml(order.short_code)}</h1>
    <div class="info">
      <p>Pembeli: ${escapeHtml(order.discord_username || 'Unknown')}</p>
      <p>Status: ${order.status}</p>
      <p>Dibuat: ${new Date(order.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</p>
      ${order.completed_at ? `<p>Selesai: ${new Date(order.completed_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</p>` : ''}
    </div>
  </div>

  <h2 style="color:#fff;margin-bottom:10px;">🛒 Item Pesanan</h2>
  <table>
    <thead><tr><th>Produk</th><th>Varian</th><th>Qty</th><th>Harga</th><th>Subtotal</th></tr></thead>
    <tbody>
      ${itemRows}
      <tr class="total-row"><td colspan="4">Total</td><td>${formatRp(order.total_int)}</td></tr>
    </tbody>
  </table>

  <h2 style="color:#fff;margin:20px 0 10px;">💬 Pesan</h2>
  <div class="messages">
    ${messageRows}
  </div>

  <div class="footer">
    <p>JambiStore V3 — Generated ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>
  </div>
</body>
</html>`;
}

function escapeHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

module.exports = { generateTranscript };
