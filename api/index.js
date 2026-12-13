'use strict';
// Vercel serverless entry: reuse the same HTTP handler as local `npm start`.
const { server } = require('../server');
module.exports = (req, res) => server.emit('request', req, res);
