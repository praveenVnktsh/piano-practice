#!/usr/bin/env node
// A stand-in for the Claude Code CLI (`claude -p --output-format json`) in tests.
// Reads the prompt on stdin, then behaves according to FAKE_CLAUDE:
//   good    → a result whose text wraps a valid course in chatter
//   garbage → a result with no JSON object in it
//   slow    → never answers (the caller's timeout must kill it)
//   fail    → an error message on stderr and exit code 1
// FAKE_CLAUDE_PIDFILE: write this process's pid there (so tests can check it was killed).
// FAKE_CLAUDE_ARGSFILE: write argv + the prompt there (so tests can check what was sent).
import {readFileSync, writeFileSync} from 'node:fs';

const GOOD_COURSE = JSON.parse(readFileSync(new URL('./good-course.json', import.meta.url), 'utf8'));

const mode = process.env.FAKE_CLAUDE || 'good';
if (process.env.FAKE_CLAUDE_PIDFILE) writeFileSync(process.env.FAKE_CLAUDE_PIDFILE, String(process.pid));

let prompt = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { prompt += chunk; });
process.stdin.on('end', () => {
  if (process.env.FAKE_CLAUDE_ARGSFILE) writeFileSync(process.env.FAKE_CLAUDE_ARGSFILE, JSON.stringify({argv: process.argv.slice(2), prompt}));
  const reply = result => process.stdout.write(JSON.stringify({type: 'result', subtype: 'success', is_error: false, result}) + '\n');
  if (mode === 'good') reply(`Here you go: ${JSON.stringify(GOOD_COURSE, null, 2)}\nGood luck!`);
  else if (mode === 'garbage') reply('Sorry, I cannot plan a course for this {piece without a closing brace');
  else if (mode === 'slow') setInterval(() => {}, 1000);
  else if (mode === 'fail') { process.stderr.write('Invalid API key · Please run /login\n'); process.exit(1); }
  else { process.stderr.write(`unknown FAKE_CLAUDE=${mode}\n`); process.exit(2); }
});
