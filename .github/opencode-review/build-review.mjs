// Builds GitHub "create a review" payloads from the reviewer agent output.
//
// Usage: node build-review.mjs <review.md> <full.diff> <out-dir>
// Env:   HEAD_SHA, HEADER (first line of the review body), MARKER (last line of the body)
//
// Writes <out-dir>/payload.json (inline comments, with suggestion blocks) and
// <out-dir>/fallback.json (body only, every finding as plain text), used if GitHub
// rejects the first one.
//
// The agent output is untrusted: it is parsed, validated against the real diff, and
// only plain strings from it reach the payload. This script runs from the default branch.
import { readFileSync, writeFileSync } from 'node:fs';

const [reviewPath, diffPath, outDir] = process.argv.slice(2);
const { HEAD_SHA, HEADER = 'OpenCode review', MARKER = '' } = process.env;

const MAX_COMMENTS = 30;
const MAX_BODY = 60000;
const SEVERITIES = ['critical', 'major', 'minor', 'nit'];

const raw = readFileSync(reviewPath, 'utf8');

// Valid RIGHT-side lines per file, from the diff hunks (added and context lines).
function parseDiff(diff) {
  const files = new Map();
  let current = null;
  let line = 0;
  for (const text of diff.split('\n')) {
    if (text.startsWith('diff --git ')) {
      current = null;
    } else if (text.startsWith('+++ ')) {
      const p = text.slice(4);
      current = p === '/dev/null' ? null : p.replace(/^b\//, '');
      if (current && !files.has(current)) files.set(current, new Set());
    } else if (current && text.startsWith('@@')) {
      const m = /\+(\d+)/.exec(text);
      line = m ? Number(m[1]) : 0;
    } else if (current && line > 0) {
      if (text.startsWith('+') || text.startsWith(' ')) {
        files.get(current).add(line);
        line += 1;
      }
      // '-' lines and "\ No newline" do not advance the new-file line number.
    }
  }
  return files;
}

function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function fenceFor(text) {
  const runs = text.match(/`+/g) ?? [];
  const longest = runs.reduce((n, r) => Math.max(n, r.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

const str = (v) => (typeof v === 'string' ? v : '');

function normalise(f) {
  if (!f || typeof f !== 'object') return null;
  const body = str(f.body).trim();
  if (!body) return null;
  const line = Number.isInteger(f.line) ? f.line : null;
  const startLine = Number.isInteger(f.start_line) ? f.start_line : null;
  return {
    path: str(f.path).replace(/^\.?\/?(pr\/)?/, ''),
    line,
    startLine: startLine !== null && line !== null && startLine < line ? startLine : null,
    severity: SEVERITIES.includes(f.severity) ? f.severity : 'minor',
    body,
    suggestion: typeof f.suggestion === 'string' ? f.suggestion : null
  };
}

function plainText(f) {
  const where = f.path ? ` ${f.path}${f.line ? `:${f.line}` : ''}` : '';
  let out = `- **[${f.severity}]${where}** — ${f.body}`;
  if (f.suggestion !== null) {
    const fence = fenceFor(f.suggestion);
    out += `\n\n  Suggested fix:\n\n${fence}\n${f.suggestion}\n${fence}`;
  }
  return out;
}

function cap(text) {
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= MAX_BODY) return text;
  // toString drops nothing, but a cut multi-byte char becomes U+FFFD: strip it.
  return `${buf.subarray(0, MAX_BODY).toString('utf8').replace(/�+$/, '')}\n\n_Truncated: output exceeded the size limit._`;
}

// Status comes from the findings' severities, never from what the model says.
function statusOf(findings) {
  const n = (...s) => findings.filter((f) => s.includes(f.severity)).length;
  const counts = SEVERITIES.map((s) => [s, n(s)]).filter(([, c]) => c > 0);
  const detail = counts.map(([s, c]) => `${c} ${s}`).join(', ');
  if (n('critical', 'major') > 0)
    return `🔴 **Blocked** — ${detail}. Fix the critical/major findings before merging.`;
  if (findings.length > 0) return `🟡 **Needs attention** — ${detail}. No blockers.`;
  return '🟢 **Approved** — no findings.';
}

function oneLine(text, max = 120) {
  const t = text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function overview(findings) {
  if (!findings.length) return [];
  const rows = findings.map(
    (f) =>
      `| ${f.severity} | ${f.path ? `\`${f.path}${f.line ? `:${f.line}` : ''}\`` : '-'} | ${oneLine(f.body)} |`
  );
  return ['#### Findings', '', '| Severity | Location | Summary |', '| --- | --- | --- |', ...rows];
}

function reviewBody(parts, status) {
  const lines = [`### ${HEADER}`, ''];
  if (status) lines.push(status, '');
  lines.push(...parts, '', MARKER);
  return cap(lines.join('\n'));
}

function write(name, body, comments) {
  const payload = { commit_id: HEAD_SHA, event: 'COMMENT', body };
  if (comments?.length) payload.comments = comments;
  writeFileSync(`${outDir}/${name}`, JSON.stringify(payload));
}

const data = extractJson(raw);
const findings = Array.isArray(data?.findings)
  ? data.findings.map(normalise).filter(Boolean)
  : null;

if (!findings) {
  // Not the expected JSON: post the raw text, as the plain-markdown review did.
  const body = reviewBody(
    [raw.trim() || 'No output from the reviewer.'],
    '⚪ **Status unknown** — the reviewer output could not be parsed, raw output below.'
  );
  write('payload.json', body);
  write('fallback.json', body);
  process.exit(0);
}

const summary = str(data.summary).trim();
const diffLines = parseDiff(readFileSync(diffPath, 'utf8'));
const comments = [];
const rest = [];

for (const f of findings) {
  const valid = diffLines.get(f.path);
  const from = f.startLine ?? f.line;
  let anchored = Boolean(valid) && f.line !== null && comments.length < MAX_COMMENTS;
  if (anchored) {
    for (let n = from; n <= f.line; n += 1) {
      if (!valid.has(n)) anchored = false;
    }
  }
  if (!anchored) {
    rest.push(f);
    continue;
  }
  let body = `**[${f.severity}]** ${f.body}`;
  if (f.suggestion !== null) {
    const fence = fenceFor(f.suggestion);
    body += `\n\n${fence}suggestion\n${f.suggestion}\n${fence}`;
  }
  const comment = { path: f.path, line: f.line, side: 'RIGHT', body };
  if (f.startLine !== null) {
    comment.start_line = f.startLine;
    comment.start_side = 'RIGHT';
  }
  comments.push(comment);
}

const head = summary || (findings.length === 0 ? 'No significant findings.' : '');
const status = statusOf(findings);
const table = overview(findings);
const counts = `${comments.length} inline comment${comments.length === 1 ? '' : 's'}`;

const inlineParts = [head, '', ...table];
if (comments.length) inlineParts.push('', `_Details and suggested fixes: ${counts} on the diff._`);
if (rest.length) {
  inlineParts.push('', '#### Findings not anchored to the diff', '', ...rest.map(plainText));
}
write('payload.json', reviewBody(inlineParts, status), comments);

const allParts = [head, '', ...table];
if (findings.length) allParts.push('', '#### Details', '', ...findings.map(plainText));
write('fallback.json', reviewBody(allParts, status));
