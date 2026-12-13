'use strict';
let handler = null;
let loadError = null;
try {
  const { server } = require('../server');
  handler = (req, res) => server.emit('request', req, res);
} catch (err) {
  loadError = err;
}
module.exports = (req, res) => {
  if (loadError) {
    res.writeHead(500, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, loadError: String((loadError && loadError.stack) || loadError) }));
  }
  return handler(req, res);
};
module.exports.config = { runtime: 'nodejs' };
