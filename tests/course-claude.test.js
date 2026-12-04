// course/claude.js: planning a course with the Claude Code CLI, driven here by a fake binary.
import {chmodSync, mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeAll, describe, expect, test, vi} from 'vitest';
import {buildPrompt, claudeArgs, extractJsonObject, planWithClaude} from '../course/claude.js';

const GOOD_COURSE = JSON.parse(readFileSync(new URL('./fixtures/good-course.json', import.meta.url), 'utf8'));
const FAKE = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url));
const INPUT = {piece: {id: 'swan-lake-theme', title: 'Swan Lake theme', measureCount: 8}, skills: [], evidence: {}, noticed: {strengths: [], mistakes: []}, history: []};
const temp = () => mkdtempSync(join(tmpdir(), 'course-claude-'));

beforeAll(() => chmodSync(FAKE, 0o755));
let warn;
beforeAll(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { delete process.env.FAKE_CLAUDE; delete process.env.FAKE_CLAUDE_PIDFILE; delete process.env.FAKE_CLAUDE_ARGSFILE; warn.mockClear(); });

const run = (mode, opts = {}) => { process.env.FAKE_CLAUDE = mode; return planWithClaude(INPUT, {bin: FAKE, ...opts}); };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

describe('extractJsonObject', () => {
  test('finds the first balanced object, ignoring braces inside strings', () => {
    expect(extractJsonObject('Sure! {"a": {"b": "}{"}, "c": [1]} and {"d": 2}')).toBe('{"a": {"b": "}{"}, "c": [1]}');
    expect(extractJsonObject('```json\n{"x": "say \\"hi\\" }"}\n```')).toBe('{"x": "say \\"hi\\" }"}');
    expect(extractJsonObject('no object { here')).toBe(null);
    expect(extractJsonObject('')).toBe(null);
  });
});

describe('the prompt and the command line', () => {
  test('the brief with the step schema filled in, then the input as JSON', () => {
    const prompt = buildPrompt(INPUT, {schemaDoc: 'SCHEMA-GOES-HERE'});
    expect(prompt).toContain('SCHEMA-GOES-HERE');
    expect(prompt).not.toContain('{{STEP_SCHEMA}}');
    expect(prompt).toContain('"swan-lake-theme"');
    expect(buildPrompt(INPUT)).not.toContain('{{STEP_SCHEMA}}'); // falls back to the built-in schema text
  });

  test('non-interactive, no session saved, no tools, no MCP servers', () => {
    expect(claudeArgs('sonnet')).toEqual(['-p', '--output-format', 'json', '--no-session-persistence', '--model', 'sonnet', '--tools', '', '--strict-mcp-config']);
  });
});

describe('planWithClaude', () => {
  test('good → the course object; the prompt goes in on stdin', async () => {
    const dir = temp();
    process.env.FAKE_CLAUDE_ARGSFILE = join(dir, 'args.json');
    expect(await run('good')).toEqual(GOOD_COURSE);
    const sent = JSON.parse(readFileSync(join(dir, 'args.json'), 'utf8'));
    expect(sent.argv).toEqual(claudeArgs('sonnet'));
    expect(sent.prompt).toContain('Swan Lake theme');
  });

  test('a validator decides: its course is returned, or null when it rejects', async () => {
    const validate = vi.fn((json, {measureCount}) => ({ok: true, course: {...json, checked: measureCount}}));
    expect(await run('good', {validate})).toMatchObject({checked: 8, pieceId: 'swan-lake-theme'});
    expect(await run('good', {validate: () => ({ok: false, errors: ['step 2: bars outside the piece']})})).toBe(null);
    expect(warn.mock.calls.flat().join(' ')).toContain('bars outside the piece');
  });

  test('garbage → null', async () => {
    expect(await run('garbage')).toBe(null);
    expect(warn).toHaveBeenCalled();
  });

  test('slow → null after the timeout, and the process is killed', async () => {
    const dir = temp();
    process.env.FAKE_CLAUDE_PIDFILE = join(dir, 'pid');
    const t0 = Date.now();
    expect(await run('slow', {timeoutMs: 200})).toBe(null);
    expect(Date.now() - t0).toBeLessThan(3000);
    const pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
    await new Promise(done => setTimeout(done, 100));
    expect(alive(pid)).toBe(false);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/timed out/);
  });

  test('fail (non-zero exit) → null, with stderr in the log', async () => {
    expect(await run('fail')).toBe(null);
    expect(warn.mock.calls.flat().join(' ')).toContain('/login');
  });

  test('a missing binary → null', async () => {
    expect(await planWithClaude(INPUT, {bin: join(temp(), 'no-such-claude')})).toBe(null);
    expect(warn).toHaveBeenCalled();
  });
});
