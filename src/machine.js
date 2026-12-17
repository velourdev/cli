import os from 'node:os';
import path from 'node:path';
import { mkdirSync, statfsSync } from 'node:fs';
import { Oops } from './ui.js';

export const HOME = process.env.VELOUR_HOME || path.join(os.homedir(), '.velour');

export function machine() {
  const memory = os.totalmem();
  mkdirSync(HOME, { recursive: true });
  const fs = statfsSync(HOME);
  return { chip: os.cpus()[0]?.model || 'Unknown chip', memory, budget: budget(memory), disk: Number(fs.bavail) * Number(fs.bsize) };
}

// How much memory macOS lets the graphics side use by default: about two thirds, three quarters on bigger Macs.
export const budget = memory => memory * (memory > 36 * 2 ** 30 ? 0.75 : 0.67);

// The file is loaded whole, and the conversation needs some room on top.
const ROOM = 1.5e9;
export function fit(bytes, limit) {
  const need = bytes + ROOM;
  return need <= limit * 0.85 ? 'good' : need <= limit ? 'tight' : 'big';
}

export function supported() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Oops('This version runs on Macs with Apple silicon only.');
}
