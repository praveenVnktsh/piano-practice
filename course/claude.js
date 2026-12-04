// Dev server only: asks the Claude Code CLI on the Mac to plan a course for a piece.
//
//   planWithClaude(input, {bin, timeoutMs, model, validate, schemaDoc}) → Promise<course | null>
//   planDetailed(input, opts)  → Promise<{course: object|null, reason: string|null}> (same, with why it failed)
//
// Runs `claude -p --output-format json --no-session-persistence --model sonnet --tools ""
// --strict-mcp-config` (no built-in tools, no MCP servers: Claude only reads the prompt and
// answers) with course/brief.md + the input as JSON on stdin, in a temp working directory so no
// project CLAUDE.md is picked up. The CLI prints {"type":"result","result":"…text…"}; the first
// balanced {…} in the text is the course. `validate(json, {measureCount})` (validateCourse from
// src/course/steps.mjs) has the last word. Any failure — missing binary, non-zero exit, timeout
// (the whole process group is killed), unparsable output, rejected course — gives null and a
// `[course]` warning in the dev-server console; the client then plans with its built-in rules.
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';

export const DEFAULT_TIMEOUT_MS = 45000;
const MAX_STDOUT = 2 * 1024 * 1024;

const BRIEF_URL = new URL('./brief.md', import.meta.url);

/** The step schema used when src/course/steps.mjs (STEP_SCHEMA_DOC) is not available. */
export const FALLBACK_STEP_SCHEMA = `A course is
{"version": 1, "pieceId": "<piece.id>", "note": "<one plain sentence: what this course focuses on>", "steps": [step, ...]}

A step is
{"stage": "check" | "skills" | "sightread" | "piece", "type": <one of the types below>,
 "title": "<short, e.g. 'B minor scale, hands together'>",
 "why": "<one plain sentence naming the evidence>", "params": {...}}

Step types and their params (nothing else is accepted):

- "exercise": a generated technical exercise.
  params {"type": "scale" | "arpeggio" | "five-finger" | "progression" | "chromatic",
          "key": "<tonic, e.g. 'B', 'F#', 'Bb'>", "mode": "major" | "minor",
          "hands": "right" | "left" | "both", "octaves": 1 | 2}
  example {"stage": "check", "type": "exercise", "title": "B minor scale, hands together",
           "why": "The piece is in B minor and you haven't played its scale yet.",
           "params": {"type": "scale", "key": "B", "mode": "minor", "hands": "both", "octaves": 1}}

- "sightread": a short passage generated in the piece's style, played once at sight.
  params {"fifths": <key signature, -7..7>, "mode": "major" | "minor", "hands": "right" | "left" | "both",
          "low": "<lowest note, e.g. 'B3'>", "high": "<highest note, e.g. 'F#5'>",
          "values": ["quarter", "eighth", "dotted-quarter", ...], "bars": 4, "seed": <integer>}
  example {"stage": "sightread", "type": "sightread", "title": "Sight-read 4 bars in B minor",
           "why": "The piece's rhythms and range, read once without stopping.",
           "params": {"fifths": 2, "mode": "minor", "hands": "right", "low": "B4", "high": "F#5",
                      "values": ["quarter", "eighth", "dotted-quarter", "half"], "bars": 4, "seed": 7}}

- "passage": bars of the piece itself. Bars are 0-based: 0 .. piece.measureCount - 1, first <= last.
  params {"first": <bar>, "last": <bar>, "hands": "right" | "left" | "both", "mode": "wait" | "timed",
          "tempo": <beats per minute 20..240> | null}
  example {"stage": "skills", "type": "passage", "title": "Bars 3–4, right hand, in Wait mode",
           "why": "You played A5 where F#5 is written four times in these bars.",
           "params": {"first": 2, "last": 3, "hands": "right", "mode": "wait", "tempo": null}}

- "notes": a tiny custom exercise written in the .notes format (at most 4000 characters):
  header lines "title: …", "time: 3/4", "key: <fifths>", then a line "---", then voices
  "RH: …" and/or "LH: …" with "|" between bars. A token is a pitch (c4, f#5, bb3), "r" (rest)
  or a chord [b2 f#3], optionally followed by a duration /1 /2 /4 /8 /16 with dots (/4.);
  a duration carries over to later tokens until changed.
  params {"source": "<the .notes text>"}
  example {"stage": "skills", "type": "notes", "title": "Dotted quarter + eighth on one note",
           "why": "The dotted rhythm is new: you have played it 3 times, cleanly once.",
           "params": {"source": "title: Dotted rhythm\\ntime: 4/4\\nkey: 2\\n---\\nRH: b4/4. b4/8 b4/4. b4/8 | f#5/4. f#5/8 b4/2 |\\n"}}

- "plan": the piece with its step-by-step learning plan (the app's own).
  params {}
  example {"stage": "piece", "type": "plan", "title": "Learn the piece step by step",
           "why": "Now the piece itself, a phrase at a time.", "params": {}}`;

/** The command-line arguments (the prompt goes on stdin). */
export function claudeArgs(model = 'sonnet') {
  return ['-p', '--output-format', 'json', '--no-session-persistence', '--model', model, '--tools', '', '--strict-mcp-config'];
}

/** course/brief.md with the step schema filled in, then the input as a JSON block. */
export function buildPrompt(input, {schemaDoc = null} = {}) {
  const brief = readFileSync(BRIEF_URL, 'utf8').replace('{{STEP_SCHEMA}}', () => (schemaDoc || FALLBACK_STEP_SCHEMA).trim());
  return `${brief.trim()}\n\n## The input\n\n\`\`\`json\n${JSON.stringify(input, null, 2)}\n\`\`\`\n`;
}

/** The first balanced {…} in `text` (braces inside JSON strings don't count), or null. */
export function extractJsonObject(text) {
  if (typeof text !== 'string') return null;
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return text.slice(start, i + 1);
    }
    return null; // never closed: later braces are inside this one
  }
  return null;
}

function killGroup(child) {
  try { process.kill(-child.pid, 'SIGKILL'); } catch {
    try { child.kill('SIGKILL'); } catch {}
  }
}

/** Runs the CLI once; resolves {stdout} or {error}. Never rejects. */
function runCli(bin, args, prompt, timeoutMs) {
  return new Promise(resolve => {
    let child, settled = false, stdout = '', stderr = '';
    const finish = out => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(out);
    };
    try {
      // detached: its own process group, so a timeout kills anything it started too
      child = spawn(bin, args, {cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'], detached: true, env: process.env});
    } catch (e) {
      return resolve({error: `could not start ${bin}: ${e.message}`});
    }
    const timer = setTimeout(() => {
      killGroup(child);
      finish({error: `timed out after ${timeoutMs} ms`});
    }, timeoutMs);
    child.on('error', e => finish({error: e.code === 'ENOENT' ? `${bin} not found` : `could not start ${bin}: ${e.message}`}));
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => {
      stdout += d;
      if (stdout.length > MAX_STDOUT) { killGroup(child); finish({error: 'output too large'}); }
    });
    child.stderr.on('data', d => { if (stderr.length < 4000) stderr += d; });
    child.on('close', (code, signal) => {
      if (code === 0) finish({stdout});
      else finish({error: `exited with ${code ?? signal}${stderr.trim() ? ': ' + stderr.trim().slice(0, 500) : ''}${!stderr.trim() && stdout.trim() ? ': ' + stdout.trim().slice(0, 500) : ''}`});
    });
    child.stdin.on('error', () => {}); // EPIPE when it exits without reading
    child.stdin.end(prompt);
  });
}

/** Like planWithClaude, but says why there is no course. */
export async function planDetailed(input, {
  bin = process.env.COURSE_CLAUDE_BIN || 'claude',
  timeoutMs = Number(process.env.COURSE_CLAUDE_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  model = 'sonnet',
  validate = null,
  schemaDoc = null,
} = {}) {
  const fail = reason => { console.warn('[course] Claude planner:', reason); return {course: null, reason}; };
  let prompt;
  try { prompt = buildPrompt(input, {schemaDoc}); } catch (e) { return fail(`could not build the prompt: ${e.message}`); }
  const run = await runCli(bin, claudeArgs(model), prompt, timeoutMs);
  if (run.error) return fail(run.error);
  let envelope;
  try { envelope = JSON.parse(run.stdout); } catch { return fail('the CLI did not print JSON'); }
  if (envelope?.is_error) return fail(`the CLI reported an error: ${String(envelope.result ?? envelope.subtype).slice(0, 300)}`);
  if (typeof envelope?.result !== 'string') return fail('no result text in the CLI output');
  const text = extractJsonObject(envelope.result);
  if (!text) return fail(`no JSON object in the answer: ${envelope.result.slice(0, 200)}`);
  let json;
  try { json = JSON.parse(text); } catch (e) { return fail(`the answer's JSON does not parse: ${e.message}`); }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return fail('the answer is not a course object');
  if (!validate) return {course: json, reason: null};
  let checked;
  try { checked = validate(json, {measureCount: input?.piece?.measureCount}); } catch (e) { return fail(`validation threw: ${e.message}`); }
  if (!checked?.ok) return fail(`the course is not valid: ${(checked?.errors || ['rejected']).join('; ')}`);
  return {course: checked.course, reason: null};
}

/** A course object from Claude, or null (see the header). */
export async function planWithClaude(input, opts = {}) {
  return (await planDetailed(input, opts)).course;
}
