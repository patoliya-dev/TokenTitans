// Token counts per agent run. Live events carry a provisional output count, so
// final numbers come from the session transcript once the agent has finished.
import fs from 'node:fs';

export const empty = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
const pick = u => ({ input: u.input_tokens || 0, output: u.output_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0 });

export class UsageMeter {
  #seen = new Map(); // message id -> { row, usage }

  add(row, message) {
    if (!message?.id || !message.usage) return;
    const now = pick(message.usage);
    const old = this.#seen.get(message.id);
    if (!old) this.#seen.set(message.id, { row, usage: empty() });
    this.#raise(this.#seen.get(message.id), now);
  }

  /** Corrects known messages with the final counts in a transcript file. */
  reconcile(file) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
    for (const line of text.split('\n')) {
      if (!line.includes('"usage"')) continue;
      try {
        const { message } = JSON.parse(line);
        const known = this.#seen.get(message?.id);
        if (known && message.usage) this.#raise(known, pick(message.usage));
      } catch { /* a line still being written */ }
    }
  }

  #raise(entry, now) {
    for (const k of Object.keys(now)) {
      const more = now[k] - entry.usage[k];
      if (more > 0) { entry.usage[k] += more; entry.row.tokens[k] += more; }
    }
  }
}
