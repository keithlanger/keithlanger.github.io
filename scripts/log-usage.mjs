// Rebuilds costs.txt from the Claude Code session logs for this project: one row per
// session file (main sessions and their subagents), in chronological order by start
// time, with token usage and API-equivalent cost. Every run rewrites the whole file,
// so nothing needs syncing by hand. Plain Node, no dependencies.
//
// Usage:  pnpm log-usage
//
// Prices are USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing
// (checked 2026-12-09). Cache writes are split by TTL: 5-minute writes cost 1.25x base
// input, 1-hour writes cost 2x. Haiku 5.5 is priced by prompt length: a request whose
// prompt (input + cache reads + cache writes) is over 100,000 tokens uses the higher tier.

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const TIERS = {
  'claude-opus-5-5': [{ upTo: Infinity, input: 4, write5m: 5, write1h: 8, read: 0.2, output: 20 }],
  'claude-sonnet-5-5': [{ upTo: Infinity, input: 2, write5m: 2.5, write1h: 4, read: 0.1, output: 10 }],
  'claude-haiku-5-5': [
    { upTo: 100_000, input: 0.1, write5m: 0.125, write1h: 0.2, read: 0.01, output: 0.5 },
    { upTo: Infinity, input: 0.5, write5m: 0.625, write1h: 1, read: 0.05, output: 2.5 },
  ],
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Claude Code stores sessions under ~/.claude/projects/<cwd with non-alphanumerics as '-'>.
const sessionDir = join(homedir(), '.claude', 'projects', root.replace(/[^a-zA-Z0-9]/g, '-'));
const costsFile = join(root, 'costs.txt');

if (!existsSync(sessionDir)) {
  console.error(`No session folder found: ${sessionDir}`);
  process.exit(1);
}

const ZERO = () => ({ calls: 0, long: 0, input: 0, write5m: 0, write1h: 0, read: 0, output: 0, cost: 0 });

// A Haiku request whose prompt is over this many tokens is billed at the higher tier.
const HAIKU_LONG_THRESHOLD = 100_000;

// Main session files sit in the project folder; subagent files sit in <session>/subagents/.
function sessionFiles() {
  const out = [];
  for (const name of readdirSync(sessionDir)) {
    if (name.endsWith('.jsonl')) out.push({ path: join(sessionDir, name), id: name.slice(0, -6), kind: 'main' });
    const sub = join(sessionDir, name, 'subagents');
    if (existsSync(sub)) {
      for (const s of readdirSync(sub)) {
        if (s.endsWith('.jsonl')) out.push({ path: join(sub, s), id: s.slice(0, -6), kind: 'subagent', parent: name });
      }
    }
  }
  return out;
}

const modelTotals = {}; // model -> totals across all files
const unpriced = new Set();

// Adds one API call's usage to a totals object.
function tally(t, c) {
  t.calls += 1;
  for (const k of ['long', 'input', 'write5m', 'write1h', 'read', 'output', 'cost']) t[k] += c[k];
}

function summarize(file) {
  const calls = new Map(); // streamed chunks repeat the same message; keep one record per id
  let start = null;
  let end = null;

  for (const line of readFileSync(file.path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.timestamp) {
      if (!start || entry.timestamp < start) start = entry.timestamp;
      if (!end || entry.timestamp > end) end = entry.timestamp;
    }
    const msg = entry.message;
    if (entry.type !== 'assistant' || !msg?.usage || msg.model === '<synthetic>') continue;
    const key = msg.id ?? entry.uuid;
    if (!calls.has(key)) calls.set(key, { model: msg.model ?? 'unknown', effort: entry.effort ?? '-', usage: msg.usage });
  }

  if (calls.size === 0) return null;
  const row = { ...file, start, end, models: new Set(), efforts: new Set(), ...ZERO() };

  for (const { model, effort, usage: u } of calls.values()) {
    const input = u.input_tokens ?? 0;
    const read = u.cache_read_input_tokens ?? 0;
    const writeAll = u.cache_creation_input_tokens ?? 0;
    // Older records lack the TTL split; treat unsplit writes as 5-minute.
    const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const write5m = u.cache_creation?.ephemeral_5m_input_tokens ?? writeAll - write1h;
    const output = u.output_tokens ?? 0;
    const prompt = input + read + write5m + write1h;
    const c = { input, write5m, write1h, read, output, cost: 0 };
    // Count Haiku requests that land in the higher-priced tier.
    c.long = model.startsWith('claude-haiku') && prompt > HAIKU_LONG_THRESHOLD ? 1 : 0;

    const tier = (TIERS[model] ?? []).find((t) => prompt <= t.upTo);
    if (tier) {
      c.cost =
        (input * tier.input + write5m * tier.write5m + write1h * tier.write1h + read * tier.read + output * tier.output) /
        1e6;
    } else {
      unpriced.add(model);
    }

    row.models.add(model);
    row.efforts.add(effort);
    tally(row, c);
    modelTotals[model] ??= ZERO();
    tally(modelTotals[model], c);
  }
  return row;
}

const rows = sessionFiles().map(summarize).filter(Boolean);
rows.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.id.localeCompare(b.id));

for (const m of unpriced) console.warn(`No price for '${m}'; its calls count as $0. Add it to TIERS.`);

// Local time, so the times match the clock on this machine.
function fmtTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtDuration(startIso, endIso) {
  if (!startIso || !endIso) return '-';
  const mins = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

const n = (x) => x.toLocaleString('en-US');
const usd = (x) => `$${x.toFixed(4)}`;
const shortModel = (m) => m.replace(/^claude-/, '');

const COLS = [
  ['Start', 16, 'l'],
  ['End', 16, 'l'],
  ['Duration', 9, 'r'],
  ['Session', 36, 'l'],
  ['Kind', 8, 'l'],
  ['Models', 18, 'l'],
  ['Effort', 14, 'l'],
  ['Calls', 6, 'r'],
  ['Long_calls', 10, 'r'],
  ['Input', 10, 'r'],
  ['Write_5m', 10, 'r'],
  ['Write_1h', 10, 'r'],
  ['Cache_read', 12, 'r'],
  ['Output', 10, 'r'],
  ['Cost_USD', 10, 'r'],
];

function line(cells) {
  return cells
    .map((c, i) => {
      const [, w, align] = COLS[i];
      return align === 'r' ? String(c).padStart(w) : String(c).padEnd(w);
    })
    .join('  ');
}

function numbers(t) {
  return [n(t.calls), n(t.long), n(t.input), n(t.write5m), n(t.write1h), n(t.read), n(t.output), usd(t.cost)];
}

const total = ZERO();
const out = [];
out.push('Claude Code usage for this project, one row per session file, in order of start time (local time).');
out.push('Generated by scripts/log-usage.mjs; rebuilt on every run. Prices checked 2026-12-09 against');
out.push('https://platform.claude.com/docs/en/about-claude/pricing. Costs are API-equivalent (list prices),');
out.push('not what the subscription actually charges.');
out.push('');
out.push(line(COLS.map(([h]) => h)));
out.push(line(COLS.map(([h, w]) => '-'.repeat(Math.min(h.length, w)))));

for (const r of rows) {
  for (const k of Object.keys(total)) total[k] += r[k];
  out.push(
    line([
      fmtTime(r.start),
      fmtTime(r.end),
      fmtDuration(r.start, r.end),
      r.id,
      r.kind === 'main' ? 'main' : `sub/${r.parent.slice(0, 8)}`,
      [...r.models].map(shortModel).join(', '),
      [...r.efforts].sort().join(', '),
      ...numbers(r),
    ]),
  );
}

out.push('');
out.push(line(['', '', '', `TOTAL (${rows.length} files)`, '', '', '', ...numbers(total)]));

out.push('');
out.push(`Haiku requests over ${n(HAIKU_LONG_THRESHOLD)} prompt tokens (higher tier): ${n(total.long)} of ${n(total.calls)} calls`);
out.push('');
out.push('By model:');
for (const [model, t] of Object.entries(modelTotals).sort(([a], [b]) => a.localeCompare(b))) {
  out.push(line(['', '', '', shortModel(model), '', '', '', ...numbers(t)]));
}

writeFileSync(costsFile, out.join('\n') + '\n');
console.log(`Wrote ${rows.length} rows to costs.txt. Total ${usd(total.cost)} across ${n(total.calls)} calls.`);
