// One idle Claude Code process that calls MCP tools directly. No model runs, so it costs no tokens.
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { cleanEnv } from './engine.js';

const IDLE = 10 * 60e3, REPLY = 20e3;

export class ClaudeLink {
  #child = null; #waiting = new Map(); #n = 0; #idle; #ready;
  constructor(root, command = 'claude') { this.root = root; this.command = command; }

  connect() { return this.#ready ||= this.#open().catch(e => { this.close(e); throw e; }); }

  async #open() {
    const child = this.#child = spawn(this.command, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config',
      '--mcp-config', path.join(this.root, '.mcp.json'), '--setting-sources', '', '--no-session-persistence'], { cwd: this.root, env: cleanEnv(), stdio: ['pipe', 'pipe', 'ignore'] });
    const gone = e => { if (this.#child === child) this.close(e?.code === 'ENOENT' ? new Error('The claude command was not found.') : new Error('Claude Code closed the connection.')); };
    child.on('error', gone); child.on('exit', gone); child.stdin.on('error', () => {});
    readline.createInterface({ input: child.stdout }).on('line', line => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.type !== 'control_response') return;
      const w = this.#waiting.get(m.response.request_id);
      if (!w) return;
      this.#waiting.delete(m.response.request_id); clearTimeout(w.timer);
      m.response.subtype === 'error' ? w.reject(new Error(m.response.error)) : w.resolve(m.response.response);
    });
    const { models = [] } = await this.#request({ subtype: 'initialize' });
    for (let i = 0; ; i++) {
      const jira = (await this.#request({ subtype: 'mcp_status' })).mcpServers?.find(s => s.name === 'jira');
      if (jira?.status === 'connected') return { models };
      if (jira?.status !== 'pending') throw new Error('Jira needs a sign-in. Run claude in this folder, then /mcp, and sign in to jira.');
      if (i > 150) throw new Error('Jira took too long to connect.');
      await new Promise(r => setTimeout(r, 100));
    }
  }

  #request(request) {
    return new Promise((resolve, reject) => {
      if (!this.#child) return reject(new Error('Claude Code is not connected.'));
      const id = `ui-${++this.#n}`;
      const timer = setTimeout(() => { this.#waiting.delete(id); reject(new Error('Jira took too long to answer.')); }, REPLY);
      this.#waiting.set(id, { resolve, reject, timer });
      this.#child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: id, request })}\n`);
    });
  }

  /** Calls one MCP tool and returns its text. */
  async call(tool, args) {
    await this.connect();
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => this.close(), IDLE); this.#idle.unref();
    const { content } = await this.#request({ subtype: 'mcp_call', tool, arguments: args });
    return typeof content === 'string' ? content : content.map(c => c.text || '').join('');
  }

  close(error = new Error('Closed')) {
    const child = this.#child;
    this.#child = null; this.#ready = null; clearTimeout(this.#idle);
    for (const w of this.#waiting.values()) { clearTimeout(w.timer); w.reject(error); }
    this.#waiting.clear();
    child?.kill();
  }
}
