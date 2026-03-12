// ─────────────────────────────────────────────────────────────────
// ui/theme.js — Jambi Store brand identity constants
// Single source of truth for colors, footer, icons.
// ─────────────────────────────────────────────────────────────────

/** Brand blue — used on every public-facing embed. */
const BRAND_COLOR = '#2B6CB0';

/** Jambi Store logo — used as thumbnail on public panels. */
const LOGO_URL = 'https://media.discordapp.net/attachments/1385654126624641095/1420418965661941810/20250902_1711_Mystical_Warrior_Runes_remix_01k44yemade2radzyc14rpjtsq.png?ex=69a79aff&is=69a6497f&hm=caace477c624db8053564c57f4365186c20d1cc10f499bef83d518ffcd583f40&=&format=webp&quality=lossless&width=350&height=350';

/** Contextual colors */
const COLOR = {
  brand:    BRAND_COLOR,
  success:  '#38A169',
  warning:  '#D69E2E',
  danger:   '#E53E3E',
  muted:    '#718096',
};

/** Universal footer line */
const FOOTER = 'Jambi Store • ON TOP!';

/** Contextual footer variants. */
const FOOTER_ADMIN  = 'Jambi Store • Panel Administrasi';
const FOOTER_STAFF  = 'Jambi Store • Panel Staff';
const FOOTER_TICKET = 'Jambi Store • Tiket Transaksi';

/** Standardised icons (emoji shortcodes). */
const ICON = {
  buy:        '🛒',
  popular:    '🔥',
  history:    '📜',
  stock:      '📦',
  warranty:   '🛡️',
  profile:    '👤',
  help:       '❓',
  order:      '📋',
  confirm:    '✅',
  cancel:     '✖️',
  category:   '📁',
  product:    '📦',
  variant:    '🏷️',
  toggle:     '🔄',
  rebuild:    '🔃',
  settings:   '⚙️',
  ticket:     '🎫',
  log:        '📋',
  staff:      '👥',
  manager:    '🛡️',
  owner:      '👑',
  error:      '⛔',
  warn:       '⚠️',
  info:       'ℹ️',
  success:    '✅',
  tos:        '📄',
  shopinfo:   'ℹ️',
};

module.exports = {
  BRAND_COLOR,
  LOGO_URL,
  COLOR,
  FOOTER,
  FOOTER_ADMIN,
  FOOTER_STAFF,
  FOOTER_TICKET,
  ICON,
};
