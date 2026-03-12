const { customAlphabet } = require('nanoid');

const alphabet = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const generate = customAlphabet(alphabet, 6);

function generateShortCode() {
  return `JMB-${generate()}`;
}

module.exports = { generateShortCode };
