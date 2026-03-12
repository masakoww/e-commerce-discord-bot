// ─────────────────────────────────────────────────────────────────
// templateParser.js — Safe placeholder replacement
// Supports: {user}, {title}, {product}, {variant}, {qty}, {role}
// ─────────────────────────────────────────────────────────────────

/**
 * Replace placeholders in a template string.
 * Unknown placeholders are left as-is (no crash).
 * @everyone / @here in values are escaped to prevent abuse.
 *
 * @param {string} template  e.g. "{role} — request {title} dari {user}"
 * @param {Record<string, string|number>} values  e.g. { role: "<@&123>", title: "Netflix", user: "<@456>" }
 * @returns {string}
 */
function parsePlaceholders(template, values = {}) {
  if (!template || typeof template !== 'string') return '';

  return template.replace(/\{(\w+)\}/g, (match, key) => {
    if (!(key in values)) return match; // unknown placeholder → keep literal

    let val = String(values[key]);

    // Sanitize: prevent @everyone / @here injection via user-supplied values
    val = val.replace(/@everyone/gi, '@\u200Beveryone');
    val = val.replace(/@here/gi, '@\u200Bhere');

    return val;
  });
}

module.exports = { parsePlaceholders };
