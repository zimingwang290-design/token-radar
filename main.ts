/**
 * make.fun competition entry: token launch radar.
 * Reads the sealed snapshot, scores pre-token protocols with lib/model.ts,
 * writes board.json, data.js, copies dashboard/ and screenshots/ to the output,
 * and writes dossier.json last with buildDossier from vendor/makefun-board.ts.
 *
 * Run command:
 * mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const args = process.argv;
  const flag = `--${name}`;
  for (let i = 2; i < args.length; i++) {
    const val = args[i];
    if (val === flag && i + 1 < args.length) {
      return args[i + 1];
    }
    if (val.startsWith(`${flag}=`)) {
      return val.slice(flag.length + 1);
    }
  }
  return fallback;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');

if (!existsSync(inputFile)) {
  process.stderr.write(`Error: input file not found: ${inputFile}\n`);
  process.exit(2);
}

const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshotContent = readFileSync(inputFile, 'utf8');
const snapshot = parseSnapshot(snapshotContent);
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);

if (issue) {
  process.stderr.write(`Board issue: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });

const boardJsonPath = join(out, 'board.json');
writeFileSync(boardJsonPath, JSON.stringify({ rows: board }) + '\n', 'utf8');

const dataJsPath = join(out, 'data.js');
writeFileSync(dataJsPath, dataScript(radar), 'utf8');

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) {
    return [];
  }
  mkdirSync(to, { recursive: true });
  const entries = readdirSync(from);
  const copied: string[] = [];
  for (const entry of entries) {
    if (entry.startsWith('.')) continue;
    const srcPath = join(from, entry);
    const destPath = join(to, entry);
    const st = statSync(srcPath);
    if (st.isDirectory()) {
      copyFiles(srcPath, destPath);
    } else if (st.isFile()) {
      copyFileSync(srcPath, destPath);
      copied.push(entry);
    }
  }
  return copied;
}

const dashboardOut = join(out, 'dashboard');
copyFiles(join(here, 'dashboard'), dashboardOut);

const screenshotsOut = join(out, 'screenshots');
const screenshotFiles = copyFiles(join(here, 'screenshots'), screenshotsOut);

if (screenshotFiles.length < 3) {
  process.stderr.write(`Error: found ${screenshotFiles.length} screenshots, expected at least 3\n`);
  process.exit(1);
}

for (const name of screenshotFiles) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`Error: invalid screenshot name: ${name}\n`);
    process.exit(1);
  }
}

writeFileSync(join(out, 'dossier.json'), buildDossier(out, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: { max_files: 400, max_bytes: 4194304 }
}));

const protocolCount = (snapshot as any).protocols?.length ?? (snapshot as any).rows?.length ?? 0;
const watchlistCount = radar.watchlist_size;
const rowCount = board.length;

process.stdout.write(`token radar: protocols=${protocolCount} watchlist=${watchlistCount} rows=${rowCount}\n`);
process.stdout.write(`token radar: written board.json, data.js, dashboard, screenshots, dossier.json\n`);
