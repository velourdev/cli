// The list comes from Velour. The files come straight from each maker's page on Hugging Face.
import path from 'node:path';
import { fit } from './machine.js';
import { Oops } from './ui.js';

const SITE = process.env.VELOUR_SITE || 'https://velour.sh';
const HUB = 'https://huggingface.co';
const ID = /^[\w][\w.-]*\/[\w][\w.-]*$/;

export async function getJson(url, what) {
  let res;
  try { res = await fetch(url, { signal: AbortSignal.timeout(30_000) }); }
  catch { throw new Oops(`Could not reach ${what}. Check your connection.`); }
  if (res.status === 401 || res.status === 403) throw new Oops('The maker of this model asks people to sign in on Hugging Face first, so Velour cannot download it.');
  if (res.status === 404) throw new Oops('That model is not there any more.');
  if (!res.ok) throw new Oops(`${what} answered with an error (${res.status}). Try again in a minute.`);
  return res.json();
}

// About 0.62 bytes per parameter at the usual 4-bit quality.
export function guess(m) {
  const x = /^([\d.]+)([BM])$/i.exec(m.size || '');
  return x ? Number(x[1]) * (x[2].toUpperCase() === 'B' ? 1e9 : 1e6) * 0.62 : null;
}

export async function stash(limit) {
  const { models } = await getJson(SITE + '/api/local', 'velour.sh');
  return models.filter(m => m.gguf && ['text', 'vision'].includes(m.kind) && ID.test(m.id) && !/encoder/i.test(m.name))
    .map(m => { const bytes = guess(m); return { ...m, bytes, fit: bytes ? fit(bytes, limit) : 'unknown' }; })
    .sort((a, b) => b.downloads - a.downloads);
}

export const matches = (list, text) => {
  const words = text.toLowerCase().split(/[\s/]+/).filter(Boolean);
  return list.filter(m => words.every(w => m.id.toLowerCase().includes(w)));
};

// An exact id, or the most pulled model that matches the words and fits this machine.
export function choose(list, text) {
  const exact = list.find(m => m.id.toLowerCase() === text.toLowerCase());
  if (exact) return exact;
  const found = matches(list, text);
  return found.find(m => m.fit === 'good') || found.find(m => m.fit === 'tight') || found[0] || (ID.test(text) ? { id: text } : null);
}

const QUALITY = ['Q4_K_M', 'Q4_K_S', 'IQ4_XS', 'IQ4_NL', 'Q4_0', 'Q4_K_L', 'Q5_K_M', 'Q5_K_S', 'Q6_K', 'Q8_0', 'IQ3_M', 'Q3_K_L', 'Q3_K_M', 'IQ3_S', 'Q3_K_S', 'IQ3_XS', 'IQ3_XXS', 'Q2_K', 'IQ2_M'];
const quantOf = name => /(?:^|[-_.])(I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)(?=$|[-_.])/i.exec(name)?.[1].toUpperCase() || null;

// Groups a repository's files into versions. Large versions come in several numbered parts.
export function versions(files) {
  const groups = new Map();
  for (const f of files) {
    const p = f.path;
    if (!/\.gguf$/i.test(p) || p.split('/').some(s => !s || s.startsWith('.')) || /mmproj|imatrix|(^|[-_/])(mtp|draft)([-_.]|$)/i.test(p) && !quantOf(path.basename(p, '.gguf')) || /mmproj|imatrix/i.test(p)) continue;
    const part = /^(.*)-(\d{5})-of-(\d{5})\.gguf$/i.exec(p);
    const key = part ? part[1] : p.replace(/\.gguf$/i, '');
    if (!groups.has(key)) groups.set(key, { name: path.basename(key), quant: quantOf(path.basename(key)), parts: part ? Number(part[3]) : 1, files: [], bytes: 0 });
    const g = groups.get(key);
    g.files.push({ path: p, size: f.size, sha256: f.lfs?.oid || null });
    g.bytes += f.size;
  }
  return [...groups.values()].filter(g => g.files.length === g.parts && g.files.every(f => /^[0-9a-f]{64}$/.test(f.sha256 || '')))
    .map(g => ({ ...g, files: g.files.sort((a, b) => a.path < b.path ? -1 : 1) }));
}

export function pickVersion(list, limit, quant) {
  if (quant) return list.find(v => v.quant === quant.toUpperCase()) || null;
  const ranked = list.filter(v => QUALITY.includes(v.quant)).sort((a, b) => QUALITY.indexOf(a.quant) - QUALITY.indexOf(b.quant) || a.name.length - b.name.length);
  return ranked.find(v => fit(v.bytes, limit) === 'good') || ranked.find(v => fit(v.bytes, limit) === 'tight') || ranked.sort((a, b) => a.bytes - b.bytes)[0] || list.sort((a, b) => a.bytes - b.bytes)[0] || null;
}

export async function details(id) {
  const info = await getJson(`${HUB}/api/models/${id}`, 'Hugging Face');
  if (!/^[0-9a-f]{40}$/.test(info.sha || '')) throw new Oops('Hugging Face did not say which version of this model is current.');
  const files = await getJson(`${HUB}/api/models/${id}/tree/${info.sha}?recursive=1`, 'Hugging Face');
  const tag = (info.tags || []).find(t => t.startsWith('license:'));
  return { id, sha: info.sha, license: tag ? tag.slice(8) : null, versions: versions(files) };
}

export const fileUrl = (id, sha, file) => `${HUB}/${id}/resolve/${sha}/${file.split('/').map(encodeURIComponent).join('/')}`;
