function formatRp(priceInt) {
  if (priceInt === null || priceInt === undefined) return 'Rp 0';
  return `Rp ${priceInt.toLocaleString('id-ID')}`;
}

module.exports = { formatRp };
