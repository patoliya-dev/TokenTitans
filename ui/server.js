import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from './lib/engine.js';
import { CHOICES } from './lib/models.js';
import { leftovers } from './lib/spec.js';
import { Tickets } from './lib/tickets.js';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const PUBLIC = path.join(import.meta.dirname, 'public');

export function createServer({ engine, tickets }) {
  const clients = new Set();
  const snapshot = () => `data: ${JSON.stringify({ tickets: tickets.view(), models: { chosen: engine.models.chosen, list: tickets.models.filter(m => CHOICES.includes(m.value)).map(m => ({ value: m.value, name: m.displayName, id: m.resolvedModel })), fallback: tickets.models.find(m => m.value === 'default')?.resolvedModel || '' }, runs: engine.view(), now: Date.now() })}\n\n`;
  let timer = null;
  const push = () => { timer ||= setTimeout(() => { timer = null; if (clients.size) { const s = snapshot(); for (const c of clients) c.write(s); } }, 250); };
  engine.on('change', push); tickets.on('change', push);
  const refresh = () => Promise.all([tickets.refresh(), engine.syncWithFiles()]);

  return http.createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    // Only this computer's own page may use the API: the server can start agents.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return send(403, { error: 'Open this page on localhost.' });
    const { pathname } = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET') {
        if (pathname === '/api/events') {
          await engine.syncWithFiles();
          if (Date.now() - tickets.data.at > 30000) refresh().catch(() => {}); // the page shows the saved list meanwhile
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
          res.write(snapshot()); clients.add(res); req.on('close', () => clients.delete(res));
          return;
        }
        const m = pathname.match(/^\/api\/runs\/([A-Z0-9_-]+)\/(spec|reports|leftovers)$/);
        if (m?.[2] === 'leftovers') return send(200, await leftovers(engine.root, m[1]));
        if (m) return send(200, m[2] === 'spec' ? engine.specFiles(m[1]) : engine.reports(m[1]));
        const file = path.join(PUBLIC, pathname === '/' ? 'index.html' : path.basename(pathname));
        if (!fs.existsSync(file)) return send(404, { error: 'Not found' });
        res.writeHead(200, { 'content-type': `${TYPES[path.extname(file)]}; charset=utf-8`, 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" });
        return res.end(fs.readFileSync(file));
      }
      if (req.method !== 'POST') return send(405, { error: 'Not allowed' });
      if (req.headers.origin !== `http://${req.headers.host}` || !req.headers['content-type']?.startsWith('application/json')) return send(403, { error: 'Request refused.' });
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length > 1e5) return send(413, { error: 'Too much text.' }); }
      const body = JSON.parse(raw || '{}');
      if (pathname === '/api/tickets/refresh') { await refresh(); return send(200, {}); }
      if (pathname === '/api/models') { engine.models.set(body.role, body.model); push(); return send(200, {}); }
      const m = pathname.match(/^\/api\/runs\/([A-Z0-9_-]+)\/(start|stop|resume|answer|reset)$/);
      if (!m) return send(404, { error: 'Not found' });
      const [, key, action] = m;
      if (action === 'start') engine.start(key, tickets.data.items.find(t => t.key === key)?.title);
      if (action === 'stop') engine.stop(key);
      if (action === 'resume') engine.resume(key);
      if (action === 'reset') await engine.reset(key, body.deleteDraft);
      if (action === 'answer') await engine.answer(key, body.gate, body);
      send(200, {});
    } catch (e) { if (!res.headersSent) send(400, { error: e.message }); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.env.UI_ROOT || path.join(import.meta.dirname, '..'));
  const dataDir = process.env.UI_DATA || path.join(import.meta.dirname, '.runs');
  const port = Number(process.env.UI_PORT || 4400);
  const engine = new Engine({ root, dataDir, model: process.env.UI_MODEL });
  const tickets = new Tickets(root, dataDir);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { tickets.link.close(); process.exit(0); });
  createServer({ engine, tickets }).listen(port, '127.0.0.1', () => {
    console.log(`TokenTitans UI: http://localhost:${port}`);
    tickets.refresh().catch(e => console.error(e.message)); // ready before the page opens
  });
}
