const VERSION = 'v1';
const SEP = ':';

function encode(action, ...params) {
  return [VERSION, action, ...params].join(SEP);
}

function decode(customId) {
  const parts = customId.split(SEP);
  const version = parts[0];
  const action = parts[1];
  const params = parts.slice(2);
  return { version, action, params };
}

function matches(customId, action) {
  const decoded = decode(customId);
  return decoded.version === VERSION && decoded.action === action;
}

module.exports = { encode, decode, matches, VERSION, SEP };
