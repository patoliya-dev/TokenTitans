import { fileURLToPath } from 'node:url';

function exitWith(message) {
  console.error(message);
  process.exit(1);
}

const portSetting = process.env.PORT ?? '8080';
const port = Number(portSetting);
if (!/^\d+$/.test(portSetting) || port < 1 || port > 65535) {
  exitWith('PORT must be a whole number from 1 to 65535');
}

// Imported only now: loading node:sqlite can print a warning, and a bad PORT must print one line.
const { createApp } = await import('./app.js');
const { openDatabase } = await import('./db.js');

const dbPath =process.env.DB_PATH || fileURLToPath(new URL('../data/app.db', import.meta.url));

createApp(openDatabase(dbPath)).listen(port, (error) => {
  if (error) exitWith(`Could not listen on port ${port}: ${error.code}`);
  console.log(`Todo API listening on port ${port}`);
});
