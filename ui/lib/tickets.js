// The open Jira tickets, loaded through the workspace's own Jira connection.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { ClaudeLink } from './claude.js';

const JQL = process.env.UI_JQL || 'statusCategory != Done ORDER BY updated DESC';

export function parseIssues(text) {
  const data = JSON.parse(text);
  const issues = data.issues?.nodes || data.issues || [];
  return issues.map(i => ({ key: i.key, title: i.fields.summary, type: i.fields.issuetype?.name || '', priority: i.fields.priority?.name || '', status: i.fields.status?.name || '' }));
}

export class Tickets extends EventEmitter {
  #running = null;
  constructor(root, dataDir, link = new ClaudeLink(root)) {
    super();
    this.link = link; this.file = path.join(dataDir, 'tickets-cache'); this.models = [];
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = { items: [], at: null }; }
  }
  get loading() { return !!this.#running; }
  view() { return { ...this.data, loading: this.loading }; }

  refresh() {
    if (!this.#running) {
      this.#running = this.#load().finally(() => { this.#running = null; this.emit('change'); });
      this.emit('change');
    }
    return this.#running;
  }

  async #load() {
    this.models = (await this.link.connect()).models;
    const saved = this.data.cloudId;
    let cloudId = saved || await this.#site(), text;
    try { text = await this.#search(cloudId); } catch (e) {
      if (!saved) throw e;
      cloudId = await this.#site(); // the remembered site may have changed
      text = await this.#search(cloudId);
    }
    this.data = { items: parseIssues(text), at: Date.now(), cloudId };
    fs.writeFileSync(this.file, JSON.stringify(this.data));
  }
  async #site() {
    const sites = JSON.parse(await this.link.call('mcp__jira__getAccessibleAtlassianResources', {}));
    const site = sites.find(s => s.scopes?.some(x => /jira/.test(x)));
    if (!site) throw new Error('Your Atlassian account has no Jira site.');
    return site.id;
  }
  #search(cloudId) {
    return this.link.call('mcp__jira__searchJiraIssuesUsingJql', { cloudId, jql: JQL, fields: ['summary', 'status', 'issuetype', 'priority'], maxResults: 50 });
  }
}
