const vercelApp = require('../apps/backend/dist/vercel');

module.exports = async function vercelHandler(req, res) {
  const handler = vercelApp.default || vercelApp;
  return handler(req, res);
};
