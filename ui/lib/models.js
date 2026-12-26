// Which model the coordinator and each agent use. Saved in the data folder.
import fs from 'node:fs';
import path from 'node:path';

export const ROLES = ['coordinator', 'analyst', 'developer', 'tester', 'reviewer'];
export const CHOICES = ['opus', 'sonnet', 'haiku', 'fable']; // the names the Agent tool accepts

export class Models {
  constructor(dataDir, coordinator = '') {
    this.file = path.join(dataDir, 'models');
    this.chosen = Object.fromEntries(ROLES.map(r => [r, ''])); // '' = default, or for an agent the model picked by ticket size
    this.chosen.coordinator = coordinator;
    try { for (const [r, m] of Object.entries(JSON.parse(fs.readFileSync(this.file, 'utf8')))) if (ROLES.includes(r) && (CHOICES.includes(m) || m === '')) this.chosen[r] = m; } catch { /* nothing saved yet */ }
  }
  set(role, model) {
    if (!ROLES.includes(role) || !(model === '' || CHOICES.includes(model))) throw new Error('Unknown model.');
    this.chosen[role] = model;
    fs.writeFileSync(this.file, JSON.stringify(this.chosen));
  }
}
