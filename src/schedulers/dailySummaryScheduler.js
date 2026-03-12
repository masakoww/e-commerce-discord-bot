// ─────────────────────────────────────────────────────────────────
// schedulers/dailySummaryScheduler.js — Daily recap at 23:59 WIB
// Timezone: Asia/Jakarta (UTC+7).
// Posts to log channel: total completed, revenue, profit,
// avg per order, top 10 products.
// ─────────────────────────────────────────────────────────────────

const moment = require('moment-timezone');
const { EmbedBuilder } = require('discord.js');
const orderRepo = require('../db/repositories/orderRepo');
const settingsRepo = require('../db/repositories/settingsRepo');
const storeRepo = require('../db/repositories/storeRepo');
const { formatRp } = require('../utils/formatPrice');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');

const TZ = 'Asia/Jakarta';
const TARGET_HOUR = 23;
const TARGET_MINUTE = 59;

let timeoutId = null;

// ── Calculate ms until next 23:59 WIB ───────────────────────────

function msUntilNext2359() {
  const now = moment.tz(TZ);
  let target = moment.tz(TZ).hour(TARGET_HOUR).minute(TARGET_MINUTE).second(0).millisecond(0);

  // If we've already passed 23:59 today, schedule for tomorrow
  if (now.isSameOrAfter(target)) {
    target.add(1, 'day');
  }

  return target.diff(now);
}

// ── Schedule loop ───────────────────────────────────────────────

function start(client) {
  const ms = msUntilNext2359();
  const nextRun = moment.tz(TZ).add(ms, 'milliseconds').format('DD/MM/YYYY HH:mm:ss');
  console.log(`[DailySummary] Next run at ${nextRun} WIB (in ${Math.round(ms / 60000)} min)`);

  timeoutId = setTimeout(async () => {
    await runSummary(client);

    // After running, schedule again for next day (recursion keeps it self-correcting)
    start(client);
  }, ms);
}

function stop() {
  if (timeoutId) {
    clearTimeout(timeoutId);
    timeoutId = null;
    console.log('[DailySummary] Stopped.');
  }
}

// ── Build & post summary ────────────────────────────────────────

async function runSummary(client) {
  try {
    const guildId = process.env.GUILD_ID;
    const store = await storeRepo.getStoreByGuild(guildId);
    if (!store) return console.error('[DailySummary] No store found.');

    const settings = await settingsRepo.getSettings(store.id);
    const channelId = settings?.log_channel_id;
    if (!channelId) return console.warn('[DailySummary] No log channel configured — skipping.');

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel) return console.warn('[DailySummary] Log channel not found.');

    // Today's date range in Asia/Jakarta
    const todayStart = moment.tz(TZ).startOf('day').toISOString();
    const todayEnd = moment.tz(TZ).endOf('day').toISOString();

    const orders = await orderRepo.getCompletedBetween(todayStart, todayEnd);

    const dateLabel = moment.tz(TZ).format('DD/MM/YYYY');

    if (orders.length === 0) {
      const emptyEmbed = new EmbedBuilder()
        .setColor(BRAND_COLOR)
        .setTitle(`📊 Rekap Harian — ${dateLabel}`)
        .setDescription('Tidak ada transaksi selesai hari ini.')
        .setFooter({ text: FOOTER })
        .setTimestamp();

      await channel.send({ embeds: [emptyEmbed] });
      console.log(`[DailySummary] Posted empty summary for ${dateLabel}`);
      return;
    }

    // Aggregate financials
    const totalCompleted = orders.length;
    const totalRevenue = orders.reduce((s, o) => s + (o.final_sell_int || o.total_int || 0), 0);
    const totalCost = orders.reduce((s, o) => s + (o.cost_int || 0), 0);
    const totalProfit = orders.reduce((s, o) => s + (o.profit_int || 0), 0);
    const avgPerOrder = Math.round(totalRevenue / totalCompleted);

    // Top 10 products by qty sold
    const productMap = new Map();
    for (const order of orders) {
      const items = order.order_items || [];
      for (const item of items) {
        const key = item.product_name;
        const existing = productMap.get(key) || { name: key, qty: 0, revenue: 0 };
        const price = item.override_unit_price_int !== null ? item.override_unit_price_int : item.unit_price_int;
        existing.qty += item.qty;
        existing.revenue += price * item.qty;
        productMap.set(key, existing);
      }
    }

    const topProducts = [...productMap.values()]
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);

    const topList = topProducts.length > 0
      ? topProducts.map((p, i) => `**${i + 1}.** ${p.name} — ${p.qty}x (${formatRp(p.revenue)})`).join('\n')
      : '_Tidak ada data_';

    const embed = new EmbedBuilder()
      .setColor(BRAND_COLOR)
      .setTitle(`📊 Rekap Harian — ${dateLabel}`)
      .addFields(
        { name: '✅ Total Transaksi Selesai', value: `**${totalCompleted}** pesanan` },
        { name: '💰 Total Revenue',           value: formatRp(totalRevenue),              inline: true },
        { name: '📈 Total Profit',            value: `**${formatRp(totalProfit)}**`,      inline: true },
        { name: '💵 Total Modal',             value: formatRp(totalCost),                 inline: true },
        { name: '📊 Rata-rata per Pesanan',   value: formatRp(avgPerOrder) },
        { name: '🏆 Top 10 Produk',           value: topList },
      )
      .setFooter({ text: `${FOOTER} • Zona Waktu: WIB (Asia/Jakarta)` })
      .setTimestamp();

    await channel.send({ embeds: [embed] });
    console.log(`[DailySummary] Posted summary for ${dateLabel} — ${totalCompleted} orders, revenue ${formatRp(totalRevenue)}`);
  } catch (e) {
    console.error('[DailySummary] Failed to generate summary:', e.message);
  }
}

module.exports = { start, stop };
