// Entry point for Plesk Node.js (Phusion Passenger)
const fs = require('node:fs');
const path = require('node:path');

for (const relPath of ['apps/backend/.env', '.env']) {
  const envPath = path.resolve(__dirname, relPath);
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
    break;
  }
}

require('./apps/backend/dist/main.js');
