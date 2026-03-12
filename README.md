# JambiStore Bot

A Discord bot for running a digital storefront end-to-end: product catalogue, ticket-based order flow, staff delivery tools, automated reviews, giveaways, announcements, and a command queue that connects to the web dashboard.

---

## What this is

JambiStore is built for small digital product stores that want everything to happen inside Discord — browsing, ordering, payment confirmation, and delivery. Each order opens a private ticket channel where staff and the buyer communicate. The bot handles the channel lifecycle, tracks financials per order, and syncs panel embeds when the catalogue changes.

The project is designed for a single store per bot instance. If you need multi-store support, the architecture requires changes to how `storeId` is scoped.

---

## Stack

- **Runtime:** Node.js 18+
- **Discord library:** discord.js v14
- **Database:** Supabase (Postgres)
- **Scheduled tasks:** moment-timezone
- **Google Sheets sync:** googleapis

---

## Project structure

```
bot/
├── src/
│   ├── index.js                   entry point, interaction router
│   ├── admin/                     slash handlers, setup wizard, import, broadcast
│   ├── interactions/              button, select, and modal handlers
│   ├── interactions/slash/        nested commands (category, product, variant, store, sync)
│   ├── db/repositories/           all Supabase queries live here
│   ├── schedulers/                review auto-post, daily summary, command queue, sheets poll
│   ├── panels/                    shop/user/request/guarantee panel builders
│   ├── webBridge/                 internal HTTP bridge (local dev only)
│   ├── core/                      sync and alert services
│   ├── utils/                     customId codec, permissions, formatting, theme
│   └── copy/                      Indonesian UI strings
├── schema.sql                     full database schema — run once on a fresh project
├── migrations/                    individual migration files for reference
├── .env.example                   environment variable template
└── package.json
```

---

## Requirements

- Node.js 18 or higher
- A Discord bot with a token, invited to your server
- A Supabase project (free tier works fine)
- Optionally, a Google Cloud service account for the Sheets sync feature

Discord permissions needed: Send Messages, Manage Channels, Embed Links, Attach Files, Read Message History, Use Application Commands.

---

## Setup

**1. Install dependencies**

```bash
cd bot
npm install
```

**2. Configure environment variables**

```bash
cp .env.example .env
```

Fill in your values. See the [ENV reference](#env-reference) below.

**3. Set up the database**

Open the SQL Editor in your Supabase project, paste the contents of `schema.sql`, and run it. Do this only once on a fresh project. If there is already data, use the files in `migrations/` to apply only the relevant changes.

**4. Register slash commands**

```bash
npm run deploy
```

This pushes all commands to your guild. Discord usually shows them within a minute or two.

**5. Start the bot**

```bash
npm start
```

On a clean start you will see the bot log in, schedulers come online, and the command poller start ticking.

**6. Keep it running on a VPS**

```bash
npm install -g pm2
pm2 start src/index.js --name jambistore-bot
pm2 save && pm2 startup
```

Useful commands: `pm2 logs jambistore-bot`, `pm2 restart jambistore-bot`, `pm2 stop jambistore-bot`.

**7. First-time store configuration**

Once the bot is online, run `/store settings` to go through the setup wizard. Then create a category, product, and variant, and run `/sync rebuild` to post the shop panels.

---

## ENV reference

| Variable | Required | Description |
|---|---|---|
| `DISCORD_TOKEN` | Yes | Bot token from the Discord Developer Portal |
| `CLIENT_ID` | Yes | Application ID of the bot |
| `GUILD_ID` | Yes | ID of the Discord server |
| `SUPABASE_URL` | Yes | Your Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Yes | Service role key (Supabase → Settings → API) |
| `BRIDGE_SECRET` | Yes | Shared secret used by the web dashboard |
| `BRIDGE_PORT` | No | Port for the local bridge server |
| `GOOGLE_SHEETS_ENABLED` | No | Set to `true` to turn on catalogue sync |
| `GOOGLE_SHEETS_ID` | No | Google Sheets spreadsheet ID |
| `GOOGLE_SHEETS_POLL_MINUTES` | No | Poll interval in minutes (default: 5) |
| `GOOGLE_APPLICATION_CREDENTIALS` | No | Path to the service account JSON file |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | No | Inline service account JSON (alternative to the file) |

Keep `SUPABASE_SERVICE_KEY` and credential files out of version control. Do not commit `.env`.

---

## Slash commands

All commands require Discord Administrator permission at the gateway level. Some handlers add a finer role check (owner, manager, or staff) on top of that.

### Admin panel

| Command | Description |
|---|---|
| `/admin-setup` | Post the admin control panel in the current channel |

### Announcements and engagement

| Command | Description |
|---|---|
| `/ann` | Send a plain-text announcement to a channel (supports `\n` and optional `@everyone`) |
| `/ann-auto` | Schedule an announcement for a specific date/time in WIB (format: `DD-MM-YYYY HH:mm`) |
| `/testimonial` | Post a formatted testimonial card with buyer info and a screenshot |
| `/giveaway start` | Start a timed giveaway with configurable duration, winners, and prize |
| `/giveaway reroll` | Pick a new winner from a finished giveaway using its message ID |
| `/broadcast-dm` | DM all customers or all members of a role. Manager-level minimum |

### Delivery and payment

| Command | Description |
|---|---|
| `/kirim` | Send product contents to the buyer via DM. Ticket channels only. Staff-level minimum |
| `/showqr` | Display a payment QR code inside a ticket channel |

### Catalogue

| Command | Subcommands |
|---|---|
| `/category` | `create`, `edit`, `delete`, `toggle` |
| `/product` | `create`, `edit`, `delete`, `toggle` |
| `/variant` | `create`, `edit`, `delete`, `toggle` |

### Store operations

| Command | Subcommands |
|---|---|
| `/store` | `settings`, `summary`, `ticketstats`, `salestop`, `export`, `help`, `setqr`, `listqr`, `deleteqr`, `setalertchannel`, `setadminrole` |

### Sync

| Command | Subcommands |
|---|---|
| `/sync` | `rebuild`, `import`, `postrequest`, `postguarantee` |

---

## Role model

Roles are resolved in this order: Discord Administrator → `owner_ids` → `manager_role_ids` → `staff_role_ids` → everyone.

- **Owner** — full access
- **Manager** — broadcast, all staff tools
- **Staff** — product delivery, ticket management
- **Everyone** — browsing and purchasing only

The role IDs are stored in `guild_settings` and set through `/store settings`.

---

## Scheduled tasks

**Review scheduler** — checks every hour for orders that have been completed for more than 7 days without a review. When found, it posts an automatic 4 or 5 star vouch to the testimonial channel.

**Daily summary** — fires at 23:59 WIB. Posts a recap to the log channel with total orders, revenue, profit, cost, and the top-selling products for the day.

**Command poller** — every 15 seconds, checks `dashboard_commands` in Supabase for pending jobs queued by the web dashboard. Supported jobs: `rebuild_panels`, `publish_announcement`, `create_category`. Each job is claimed atomically so a restart mid-execution won't process the same row twice.

**Sheets poller** — optional. Pulls product and variant data from a Google Sheet, diffs it against the database, and triggers a panel rebuild if anything changed.

---

## Dashboard integration

The bot works alongside a Next.js web dashboard. They communicate in two ways:

- The dashboard inserts rows into `dashboard_commands`, and the bot picks them up on the next poll cycle.
- For local development there is also a lightweight HTTP bridge server at `127.0.0.1`. It validates each request with HMAC-SHA256 signing and a 30-second replay window.

Both paths call the same internal `rebuildAllPanels` function, so the result is consistent.

---

## Database overview

Key tables:

- Store and config: `stores`, `guild_settings`
- Catalogue: `categories`, `products`, `variants`
- Orders: `orders`, `order_items`, `order_audit_logs`
- Panel tracking: `panel_registry`
- Engagement: `reviews`, `review_requests`, `giveaways`, `announcements`
- Dashboard: `dashboard_commands`, `dashboard_audit_logs`, `dashboard_users`
- Stats: `store_counters`, `store_stats`

Orders use a short human-readable `short_code` for display. Catalogue items use soft-toggle (`is_active`) rather than hard deletion to preserve order history.

---

## Extending the bot

**New slash command:**
1. Define it in `src/admin/deployAdmin.js`
2. Add a handler in `src/index.js` or under `src/interactions/slash/`
3. Apply the right permission guard
4. Run `npm run deploy`

**New button, modal, or select menu:**
1. Encode a custom ID using the `customId` utility
2. Wire the action in the `InteractionCreate` router in `index.js`
3. Store any flow state in the database — do not rely on in-memory objects across restarts

**New scheduled job:**
1. Create a module in `src/schedulers/` with `start()` and `stop()` exports
2. Call `start()` from the `ClientReady` handler
3. Make the job idempotent — it will run repeatedly

**New database column or table:**
1. Write a migration file in `migrations/`
2. Update the relevant repository under `src/db/repositories/`
3. Do not re-run `schema.sql` on an existing database

---

## Troubleshooting

**Bot won't log in** — Check `DISCORD_TOKEN`. If you recently regenerated it, restart the bot with the updated value.

**Slash commands not showing** — Run `npm run deploy` and wait a couple of minutes for Discord to propagate the changes.

**Database errors** — Verify `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`, and confirm `schema.sql` was applied successfully.

**Broadcast failures** — Most users block DMs from bots. A high failure rate is expected and is not a bug.

**Sheets sync not running** — Confirm `GOOGLE_SHEETS_ENABLED=true`, `GOOGLE_SHEETS_ID` is set, and the service account has editor access on the sheet.

---

## License

See `LICENSE`.
