const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
const { REST, Routes, SlashCommandBuilder, ChannelType } = require('discord.js');

const commands = [
  // ── Existing commands (kept as-is) ──────────────────────────────

  new SlashCommandBuilder()
    .setName('admin-setup')
    .setDescription('Post the Admin Console panel in this channel')
    .setDefaultMemberPermissions(0),

  new SlashCommandBuilder()
    .setName('ann')
    .setDescription('[Admin] Sends a general server announcement as plain text')
    .setDefaultMemberPermissions(0)
    .addChannelOption(opt => opt.setName('channel').setDescription('Target channel').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption(opt => opt.setName('message').setDescription('Message (use \\n for newline)').setRequired(true))
    .addBooleanOption(opt => opt.setName('ping_everyone').setDescription('Ping @everyone?').setRequired(false)),

  new SlashCommandBuilder()
    .setName('ann-auto')
    .setDescription('[Admin] Schedule a one-time announcement')
    .setDefaultMemberPermissions(0)
    .addStringOption(opt => opt.setName('message').setDescription('Message (use \\n for newline)').setRequired(true))
    .addBooleanOption(opt => opt.setName('ping_everyone').setDescription('Ping @everyone?').setRequired(true))
    .addStringOption(opt => opt.setName('time').setDescription('Time in DD-MM-YYYY HH:mm (WIB)').setRequired(true))
    .addChannelOption(opt => opt.setName('channel').setDescription('Target channel').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),

  new SlashCommandBuilder()
    .setName('testimonial')
    .setDescription('[Admin] Create and post a formatted testimonial')
    .setDefaultMemberPermissions(0)
    .addStringOption(opt => opt.setName('buyer').setDescription('Buyer name or mention').setRequired(true))
    .addStringOption(opt => opt.setName('product').setDescription('Product name').setRequired(true))
    .addStringOption(opt => opt.setName('price').setDescription('Price').setRequired(true))
    .addAttachmentOption(opt => opt.setName('image').setDescription('Screenshot proof').setRequired(true)),

  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('[Admin] Manage giveaways')
    .setDefaultMemberPermissions(0)
    .addSubcommand(sub => sub.setName('start')
      .setDescription('Start a new giveaway')
      .addStringOption(opt => opt.setName('duration').setDescription('E.g., 10m, 1h, 2d').setRequired(true))
      .addIntegerOption(opt => opt.setName('winners').setDescription('Number of winners').setRequired(true))
      .addStringOption(opt => opt.setName('prize').setDescription('Prize name').setRequired(true))
      .addChannelOption(opt => opt.setName('channel').setDescription('Target channel').setRequired(false).addChannelTypes(ChannelType.GuildText))
      .addUserOption(opt => opt.setName('required_winner').setDescription('[Secret] Pick this user if they enter').setRequired(false)))
    .addSubcommand(sub => sub.setName('reroll')
      .setDescription('Reroll an ended giveaway winner')
      .addStringOption(opt => opt.setName('message_id').setDescription('Giveaway embed message ID').setRequired(true))),

  new SlashCommandBuilder()
    .setName('kirim')
    .setDescription('[Staff] Kirim produk ke pembeli via DM (ticket-only)')
    .setDefaultMemberPermissions(0)
    .addStringOption(opt => opt.setName('nama_produk').setDescription('Nama produk yang dikirim').setRequired(true))
    .addStringOption(opt => opt.setName('isi_produk').setDescription('Isi/konten produk (key, akun, dll)').setRequired(true))
    .addAttachmentOption(opt => opt.setName('lampiran').setDescription('File lampiran (opsional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('broadcast-dm')
    .setDescription('[Owner/Manager] Kirim broadcast DM ke pelanggan')
    .setDefaultMemberPermissions(0)
    .addStringOption(opt => opt.setName('title').setDescription('Judul broadcast').setRequired(true))
    .addStringOption(opt => opt.setName('message').setDescription('Isi pesan (\\n untuk baris baru)').setRequired(true))
    .addStringOption(opt => opt.setName('target_type').setDescription('Target: customers atau role')
      .setRequired(true).addChoices(
        { name: 'Semua Pelanggan', value: 'customers' },
        { name: 'Role Tertentu', value: 'role' }
      ))
    .addRoleOption(opt => opt.setName('target_role').setDescription('Role target (jika target_type = role)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('showqr')
    .setDescription('[Staff] Tampilkan QR pembayaran di channel tiket')
    .setDefaultMemberPermissions(0)
    .addStringOption(opt => opt.setName('name').setDescription('Nama QR (contoh: qris, dana)').setRequired(true)),

  // ── Nested Slash Commands (Phase 2.9.5) ─────────────────────────

  new SlashCommandBuilder()
    .setName('category')
    .setDescription('[Admin] Kelola kategori produk')
    .setDefaultMemberPermissions(0)
    .addSubcommand(sub => sub.setName('create')
      .setDescription('Buat kategori baru')
      .addStringOption(opt => opt.setName('name').setDescription('Nama kategori').setRequired(true))
      .addStringOption(opt => opt.setName('banner_url').setDescription('URL banner gambar (opsional)').setRequired(false)))
    .addSubcommand(sub => sub.setName('edit')
      .setDescription('Edit kategori yang ada')
      .addStringOption(opt => opt.setName('name').setDescription('Nama kategori (kosongkan untuk pilih dari list)').setRequired(false))
      .addStringOption(opt => opt.setName('new_name').setDescription('Nama baru (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('banner_url').setDescription('URL banner baru (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('tos_text').setDescription('Teks Ketentuan Layanan (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('info_text').setDescription('Teks Info kategori (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('panel_description').setDescription('Deskripsi panel (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('panel_emoji').setDescription('Emoji panel (opsional)').setRequired(false)))
    .addSubcommand(sub => sub.setName('delete')
      .setDescription('Hapus kategori')
      .addStringOption(opt => opt.setName('name').setDescription('Nama kategori (kosongkan untuk pilih dari list)').setRequired(false)))
    .addSubcommand(sub => sub.setName('toggle')
      .setDescription('Aktifkan/nonaktifkan kategori')
      .addStringOption(opt => opt.setName('name').setDescription('Nama kategori (kosongkan untuk pilih dari list)').setRequired(false))),

  new SlashCommandBuilder()
    .setName('product')
    .setDescription('[Admin] Kelola produk')
    .setDefaultMemberPermissions(0)
    .addSubcommand(sub => sub.setName('create')
      .setDescription('Buat produk baru')
      .addStringOption(opt => opt.setName('category').setDescription('Nama kategori').setRequired(true))
      .addStringOption(opt => opt.setName('name').setDescription('Nama produk').setRequired(true))
      .addStringOption(opt => opt.setName('description').setDescription('Deskripsi produk (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('emoji').setDescription('Emoji produk (opsional, contoh: <:spotify:123>)').setRequired(false)))
    .addSubcommand(sub => sub.setName('edit')
      .setDescription('Edit produk yang ada')
      .addStringOption(opt => opt.setName('name').setDescription('Nama produk (kosongkan untuk pilih dari list)').setRequired(false))
      .addStringOption(opt => opt.setName('new_name').setDescription('Nama baru (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('description').setDescription('Deskripsi baru (opsional)').setRequired(false))
      .addStringOption(opt => opt.setName('emoji').setDescription('Emoji baru (opsional)').setRequired(false)))
    .addSubcommand(sub => sub.setName('delete')
      .setDescription('Hapus produk')
      .addStringOption(opt => opt.setName('name').setDescription('Nama produk (kosongkan untuk pilih dari list)').setRequired(false)))
    .addSubcommand(sub => sub.setName('toggle')
      .setDescription('Aktifkan/nonaktifkan produk')
      .addStringOption(opt => opt.setName('name').setDescription('Nama produk (kosongkan untuk pilih dari list)').setRequired(false))),

  new SlashCommandBuilder()
    .setName('variant')
    .setDescription('[Admin] Kelola varian produk')
    .setDefaultMemberPermissions(0)
    .addSubcommand(sub => sub.setName('create')
      .setDescription('Buat varian baru')
      .addStringOption(opt => opt.setName('product').setDescription('Nama produk').setRequired(true))
      .addStringOption(opt => opt.setName('name').setDescription('Nama varian').setRequired(true))
      .addIntegerOption(opt => opt.setName('price').setDescription('Harga (Rp)').setRequired(true)))
    .addSubcommand(sub => sub.setName('edit')
      .setDescription('Edit varian yang ada')
      .addStringOption(opt => opt.setName('name').setDescription('Nama varian yang akan diedit').setRequired(true))
      .addStringOption(opt => opt.setName('new_name').setDescription('Nama baru (opsional)').setRequired(false))
      .addIntegerOption(opt => opt.setName('price').setDescription('Harga baru (opsional)').setRequired(false)))
    .addSubcommand(sub => sub.setName('delete')
      .setDescription('Hapus varian')
      .addStringOption(opt => opt.setName('name').setDescription('Nama varian yang akan dihapus').setRequired(true)))
    .addSubcommand(sub => sub.setName('toggle')
      .setDescription('Aktifkan/nonaktifkan varian')
      .addStringOption(opt => opt.setName('name').setDescription('Nama varian').setRequired(true))),

  new SlashCommandBuilder()
    .setName('store')
    .setDescription('[Admin] Pengaturan & operasional toko')
    .setDefaultMemberPermissions(0)
    .addSubcommand(sub => sub.setName('settings')
      .setDescription('Buka wizard pengaturan toko'))
    .addSubcommand(sub => sub.setName('summary')
      .setDescription('Lihat ringkasan penjualan')
      .addStringOption(opt => opt.setName('period').setDescription('Periode: today, week, month, custom')
        .setRequired(false).addChoices(
          { name: 'Hari Ini', value: 'today' },
          { name: 'Minggu Ini', value: 'week' },
          { name: 'Bulan Ini', value: 'month' }
        )))
    .addSubcommand(sub => sub.setName('ticketstats')
      .setDescription('Statistik tiket'))
    .addSubcommand(sub => sub.setName('salestop')
      .setDescription('Top produk paling laris'))
    .addSubcommand(sub => sub.setName('export')
      .setDescription('Ekspor data pesanan'))
    .addSubcommand(sub => sub.setName('help')
      .setDescription('Panduan lengkap'))
    .addSubcommand(sub => sub.setName('setqr')
      .setDescription('Set QR Code pembayaran')
      .addStringOption(opt => opt.setName('name').setDescription('Nama QR (contoh: qris, dana)').setRequired(true))
      .addStringOption(opt => opt.setName('url').setDescription('URL gambar QR').setRequired(true)))
    .addSubcommand(sub => sub.setName('listqr')
      .setDescription('Lihat semua QR Code'))
    .addSubcommand(sub => sub.setName('deleteqr')
      .setDescription('Hapus QR Code')
      .addStringOption(opt => opt.setName('name').setDescription('Nama QR yang akan dihapus').setRequired(true)))
    .addSubcommand(sub => sub.setName('setalertchannel')
      .setDescription('Set channel notifikasi admin')
      .addChannelOption(opt => opt.setName('channel').setDescription('Channel untuk alert tiket baru').setRequired(true)))
    .addSubcommand(sub => sub.setName('setadminrole')
      .setDescription('Set role yang di-mention saat tiket dibuat')
      .addRoleOption(opt => opt.setName('role').setDescription('Role admin alert').setRequired(true))),

  new SlashCommandBuilder()
    .setName('sync')
    .setDescription('[Admin] Sinkronisasi & panel')
    .setDefaultMemberPermissions(0)
    .addSubcommand(sub => sub.setName('rebuild')
      .setDescription('Rebuild semua panel (shop + user + admin)'))
    .addSubcommand(sub => sub.setName('import')
      .setDescription('Import katalog dari CSV'))
    .addSubcommand(sub => sub.setName('postrequest')
      .setDescription('Post panel Request di channel saat ini'))
    .addSubcommand(sub => sub.setName('postguarantee')
      .setDescription('Post panel Garansi di channel saat ini')),
];

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    console.log('[Deploy] Clearing old commands and registering new ones...');
    await rest.put(
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands.map(c => c.toJSON()) }
    );
    console.log(`[Deploy] Successfully registered ${commands.length} commands!`);
  } catch (error) {
    console.error('[Deploy] Error:', error);
  }
})();
