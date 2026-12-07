#!/usr/bin/env node
/* ============================================
   CHANGE LOG & ROLLBACK TOOL
   Records every change to the working tree as a numbered entry in
   CHANGELOG.md, with a patch file and a one-command undo.

   Usage (from anywhere inside the repo):
     node tools/changelog.js status          what changed since the last entry
     node tools/changelog.js log "message"   record those changes as a new entry
     node tools/changelog.js undo <n>        roll back entry n (itself logged, so undo is undoable)

   Snapshots are stored as hidden git commits under refs/changelog/ — your
   branch, staging area and commit history are never touched. They live only
   in this clone; the patch files in changelog/patches/ are the portable copy.
   ============================================ */

'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const LOG_FILE = path.join(ROOT, 'CHANGELOG.md');
const DIR = path.join(ROOT, 'changelog');
const PATCH_DIR = path.join(DIR, 'patches');
const INDEX_FILE = path.join(DIR, 'index.json');
const REF = 'refs/changelog/last';
const MARKER = '<!-- entries: newest first -->';

// The log's own files are never part of an entry
const PATHSPEC = ['--', '.', ':!CHANGELOG.md', ':!CHECKLIST.md', ':!changelog'];

function git(args, opts = {}) {
    // safecrlf=false silences the per-file "LF will be replaced by CRLF" warnings on Windows
    return execFileSync('git', ['-c', 'core.safecrlf=false', ...args],
        { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 << 20, ...opts });
}

function tryGit(args) {
    try { return git(args, { stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return null; }
}

function fail(msg) {
    console.error(msg);
    process.exit(1);
}

// ─── Snapshots ──────────────────────────────

// Tree of the whole working tree (tracked + untracked, minus .gitignore), built in a throwaway index
function snapshotTree() {
    const tmpIndex = path.join(os.tmpdir(), `changelog-index-${process.pid}`);
    const env = { ...process.env, GIT_INDEX_FILE: tmpIndex };
    try {
        if (tryGit(['rev-parse', '--verify', 'HEAD'])) git(['read-tree', 'HEAD'], { env });
        git(['add', '-A', ...PATHSPEC], { env });
        return git(['write-tree'], { env }).trim();
    } finally {
        fs.rmSync(tmpIndex, { force: true });
    }
}

function lastSnapshot() {
    return tryGit(['rev-parse', '--verify', REF]);
}

function saveSnapshot(tree, parent, message) {
    const args = ['commit-tree', tree, '-m', message];
    if (parent) args.push('-p', parent);
    const commit = git(args).trim();
    git(['update-ref', REF, commit]);
    return commit;
}

// ─── Index & log file ──────────────────────────────

function readIndex() {
    if (!fs.existsSync(INDEX_FILE)) return { entries: [] };
    return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
}

function writeIndex(index) {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2) + '\n');
}

function localTimestamp() {
    const d = new Date(), p = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function changedFiles(from, to) {
    return git(['diff', '--name-status', '--no-renames', from, to, ...PATHSPEC])
        .split('\n').filter(Boolean)
        .map(line => { const [status, file] = line.split('\t'); return { status, file }; });
}

function appendToLog(entry) {
    const pad = String(entry.n).padStart(3, '0');
    const files = entry.files.map(f => `- \`${f.status}\` ${f.file}`).join('\n');
    const block = [
        `## #${entry.n} — ${entry.date} — ${entry.message}`,
        '',
        files,
        '',
        `Patch: [changelog/patches/${pad}.patch](changelog/patches/${pad}.patch) · Undo: \`node tools/changelog.js undo ${entry.n}\``,
        ''
    ].join('\n');

    let text = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8') : `# Change Log\n\n${MARKER}\n`;
    if (!text.includes(MARKER)) text += `\n${MARKER}\n`;
    text = text.replace(MARKER, `${MARKER}\n\n${block}`).replace(/\n{3,}/g, '\n\n');
    fs.writeFileSync(LOG_FILE, text);
}

// ─── Commands ──────────────────────────────

function status() {
    const prev = lastSnapshot();
    if (!prev) fail('No snapshot yet. Run: node tools/changelog.js log "Baseline"');
    const tree = snapshotTree();
    const files = changedFiles(prev, tree);
    if (files.length === 0) return console.log('No changes since the last entry.');
    console.log('Changed since the last entry:');
    files.forEach(f => console.log(`  ${f.status}  ${f.file}`));
}

function log(message) {
    if (!message) fail('Usage: node tools/changelog.js log "what you changed"');

    const prev = lastSnapshot();
    const tree = snapshotTree();

    if (!prev) {
        saveSnapshot(tree, null, 'changelog baseline');
        writeIndex(readIndex());
        return console.log('Baseline recorded. Future changes are logged against this state.');
    }

    const files = changedFiles(prev, tree);
    if (files.length === 0) return console.log('No changes since the last entry — nothing logged.');

    const index = readIndex();
    const n = index.entries.length ? index.entries[index.entries.length - 1].n + 1 : 1;
    const after = saveSnapshot(tree, prev, `changelog #${n}: ${message}`);

    fs.mkdirSync(PATCH_DIR, { recursive: true });
    const patch = git(['diff', '--binary', '--no-renames', prev, after, ...PATHSPEC]);
    fs.writeFileSync(path.join(PATCH_DIR, `${String(n).padStart(3, '0')}.patch`), patch);

    const entry = {
        n,
        date: localTimestamp(),
        message,
        before: prev,
        after,
        files
    };
    index.entries.push(entry);
    writeIndex(index);
    appendToLog(entry);

    console.log(`Logged #${n}: ${message} (${files.length} file${files.length === 1 ? '' : 's'})`);
}

// Restores each file in the entry to its state before the entry, but only if the file
// still matches the state right after it — otherwise a later change would be lost.
function undo(nArg) {
    const n = parseInt(nArg, 10);
    const index = readIndex();
    const entry = index.entries.find(e => e.n === n);
    if (!entry) fail(`No entry #${nArg}. See CHANGELOG.md for entry numbers.`);

    const blobAt = (commit, file) => tryGit(['rev-parse', `${commit}:${file}`]);
    const currentBlob = (file) => fs.existsSync(path.join(ROOT, file)) ? git(['hash-object', '--', file]).trim() : null;

    const conflicts = entry.files.filter(f => currentBlob(f.file) !== blobAt(entry.after, f.file));
    if (conflicts.length) {
        console.error(`Can't undo #${n} cleanly — these files changed after it:`);
        conflicts.forEach(f => {
            const later = index.entries.filter(e => e.n > n && e.files.some(x => x.file === f.file)).map(e => `#${e.n}`);
            console.error(`  ${f.file}${later.length ? `  (also changed in ${later.join(', ')} — undo those first, newest first)` : '  (unlogged edits — log or discard them first)'}`);
        });
        process.exit(1);
    }

    for (const { file } of entry.files) {
        const abs = path.join(ROOT, file);
        if (blobAt(entry.before, file)) {
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            // --filters applies the repo's line-ending settings, matching a normal checkout
            fs.writeFileSync(abs, git(['cat-file', '--filters', `${entry.before}:${file}`], { encoding: 'buffer' }));
        } else {
            fs.rmSync(abs, { force: true });
        }
    }

    console.log(`Rolled back #${n}.`);
    log(`Undo #${n}: ${entry.message}`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'status') status();
else if (cmd === 'log') log(rest.join(' ').trim());
else if (cmd === 'undo') undo(rest[0]);
else fail('Usage: node tools/changelog.js <status | log "message" | undo <n>>');
