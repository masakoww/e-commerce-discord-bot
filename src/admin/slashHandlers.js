const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const ms = require('ms');

async function handleAnn(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = interaction.options.getChannel('channel');
  const message = interaction.options.getString('message').replace(/\\n/g, '\n');
  const shouldPing = interaction.options.getBoolean('ping_everyone') ?? false;

  const finalContent = shouldPing ? `@everyone\n\n${message}` : message;

  try {
    await channel.send({
      content: finalContent,
      allowedMentions: { parse: ['everyone'] }
    });
    await interaction.editReply({ content: `✅ Announcement successfully sent to ${channel}.` });
  } catch (error) {
    console.error('Failed to send announcement:', error);
    await interaction.editReply({ 
      content: '❌ Error: Could not send the announcement. Please check permissions.' 
    });
  }
}

async function handleAnnAuto(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const moment = require('moment-timezone');

  const msg = interaction.options.getString('message').replace(/\\n/g, '\n');
  const pingEveryone = interaction.options.getBoolean('ping_everyone');
  const inputTime = interaction.options.getString('time');
  const channel = interaction.options.getChannel('channel');

  const targetTime = moment.tz(inputTime, 'DD-MM-YYYY HH:mm', 'Asia/Jakarta');
  if (!targetTime.isValid()) {
    return interaction.editReply({
      content: '❌ Format waktu salah. Gunakan: `DD-MM-YYYY HH:mm` (contoh: `18-07-2025 20:00`).'
    });
  }

  const now = moment.tz('Asia/Jakarta');
  const delayMs = targetTime.diff(now);
  if (delayMs <= 0) {
    return interaction.editReply({ content: '❌ Waktu harus di masa depan.' });
  }

  setTimeout(async () => {
    try {
      await channel.send({
        content: `${pingEveryone ? '@everyone\n\n' : ''}${msg}`,
        allowedMentions: { parse: ['everyone'] }
      });
      console.log(`[AnnAuto] Pengumuman dikirim ke #${channel.name}: ${msg}`);
    } catch (err) {
      console.error('[AnnAuto] Gagal mengirim pengumuman:', err);
    }
  }, delayMs);

  await interaction.editReply({
    content: `✅ Pengumuman dijadwalkan untuk dikirim pada **${targetTime.format('DD-MM-YYYY HH:mm')} WIB** ke ${channel}.`
  });
}

async function handleTestimonial(interaction, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const testimonialChannelId = settings?.testimonial_channel_id;
  if (!testimonialChannelId) {
    return interaction.editReply({ content: '❌ Error: Channel testimoni belum diatur. Set melalui Admin Setup.' });
  }
  const testimonialChannel = await interaction.client.channels.fetch(testimonialChannelId).catch(() => null);
  if (!testimonialChannel) {
    return interaction.editReply({ content: `❌ Error: Tidak dapat menemukan channel testimoni yang diatur.` });
  }

  const buyer = interaction.options.getString('buyer');
  const product = interaction.options.getString('product');
  const price = interaction.options.getString('price');
  const image = interaction.options.getAttachment('image');

  const embed = new EmbedBuilder()
    .setColor('#7CFC00')
    .setTitle('🌟 Testimoni Pelanggan Baru 🌟')
    .addFields(
      { name: 'Pembeli', value: buyer, inline: true },
      { name: 'Produk', value: product, inline: true },
      { name: 'Harga', value: price, inline: true }
    )
    .setImage(image.url)
    .setTimestamp()
    .setFooter({ text: interaction.guild.name, iconURL: interaction.guild.iconURL() });

  try {
    await testimonialChannel.send({ embeds: [embed] });
    await interaction.editReply({ content: '✅ Testimoni berhasil diposting.' });
  } catch (error) {
    console.error('Gagal memposting testimoni:', error);
    await interaction.editReply({ content: 'Terjadi kesalahan saat mencoba memposting testimoni.' });
  }
}

async function handleGiveaway(interaction, storeId) {
  const subcommand = interaction.options.getSubcommand();
  const { supabase } = require('../db/supabase');

  if (subcommand === 'start') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const durationStr = interaction.options.getString('duration');
    const winnerCount = interaction.options.getInteger('winners');
    const prize = interaction.options.getString('prize');
    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const requiredWinner = interaction.options.getUser('required_winner');

    const durationMs = ms(durationStr);
    if (!durationMs) {
      return interaction.editReply({ content: '❌ Format durasi tidak valid. Gunakan format seperti `10m`, `1h`, atau `2d`.' });
    }

    const endTime = Date.now() + durationMs;
    const endTimeTimestamp = Math.floor(endTime / 1000);

    const embed = new EmbedBuilder()
      .setColor('#FFD700')
      .setTitle(`🎉 Giveaway: ${prize} 🎉`)
      .setDescription(`Klik tombol "Ikut Serta!" untuk berpartisipasi.\n\n**Berakhir:** <t:${endTimeTimestamp}:R>\n**Pemenang:** ${winnerCount}`)
      .setTimestamp(endTime)
      .setFooter({ text: 'Berakhir pada' });
      
    const button = new ButtonBuilder()
      .setCustomId('giveaway_enter')
      .setLabel('Ikut Serta!')
      .setStyle(ButtonStyle.Success)
      .setEmoji('🎁');

    const row = new ActionRowBuilder().addComponents(button);
    const giveawayMessage = await channel.send({ embeds: [embed], components: [row] });

    await supabase.from('giveaways').insert({
      message_id: giveawayMessage.id,
      store_id: storeId,
      channel_id: channel.id,
      prize: prize,
      winner_count: winnerCount,
      end_time: endTime,
      is_active: true,
      required_winner_id: requiredWinner ? requiredWinner.id : null,
      entrants: [],
      winners: []
    });
    
    await interaction.editReply({ content: `✅ Giveaway untuk **${prize}** berhasil dimulai di channel ${channel}!` });
  } 
  else if (subcommand === 'reroll') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const messageId = interaction.options.getString('message_id');
    
    const { data: doc, error } = await supabase.from('giveaways').select('*').eq('message_id', messageId).single();
    if (error || !doc) return interaction.editReply('❌ Giveaway ini tidak ditemukan.');
    if (doc.is_active) return interaction.editReply('❌ Giveaway masih berjalan.');

    const entrants = doc.entrants || [];
    if (entrants.length === 0) return interaction.editReply('❌ Tidak ada peserta untuk diundi ulang.');

    const previousWinners = doc.winners || [];
    const newEntrantsPool = entrants.filter(id => !previousWinners.includes(id));
    
    if (newEntrantsPool.length === 0) {
      return interaction.editReply('❌ Tidak ada peserta lain yang tersisa untuk diundi ulang.');
    }

    const newWinnerId = newEntrantsPool[Math.floor(Math.random() * newEntrantsPool.length)];
    
    await supabase.from('giveaways').update({
      winners: [...previousWinners, newWinnerId]
    }).eq('message_id', messageId);

    const channel = await interaction.client.channels.fetch(doc.channel_id).catch(() => null);
    if (channel) {
      await channel.send(`🎉 Pemenang baru telah diundi ulang untuk **${doc.prize}**! Selamat, <@${newWinnerId}>!`);
    }

    await interaction.editReply({ content: `✅ Berhasil mengundi ulang pemenang.` });
  }
}

module.exports = {
  handleAnn,
  handleAnnAuto,
  handleTestimonial,
  handleGiveaway,
};
