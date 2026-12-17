import { parseArgs } from 'node:util';
import { converse, reply } from './chat.js';
import { start } from './engine.js';
import { findInstalled, installed, pull, remove } from './library.js';
import { machine, supported } from './machine.js';
import { matches, stash } from './stash.js';
import { amber, bold, confirm, dim, Oops, safe, short, size } from './ui.js';

const HELP = `${bold('Velour')}  uncensored open models on your own machine

  velour list [words]          models in the Stash that fit this Mac
  velour run <model>           download if needed, then chat
  velour run <model> "text"    ask one thing and leave
  velour pull <model>          download only
  velour serve <model>         a local API for your own apps
  velour installed             what is on this Mac
  velour rm <model>            delete a model
  velour check                 what this Mac can run

Part of a name is enough: velour run qwen 9b

  --all            list models that are too big as well
  --quant Q5_K_M   choose a version
  --context 16384  how much of the chat the model remembers (default 8192)
  --think          let the model think before it answers (slower)
  --port 8686      port for velour serve
  --cloud          run a hosted model with your Velour key (VELOUR_API_KEY)
  --yes            do not ask before downloading or deleting`;

const FIT = { good: 'runs well', tight: 'tight fit', big: 'too big', unknown: 'size unknown' };
const whole = (v, name, min, max) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw new Oops(`--${name} needs a number from ${min} to ${max}.`); return n; };

export async function main(argv) {
  let args;
  try {
    args = parseArgs({ args: argv, allowPositionals: true, options: {
      all: { type: 'boolean' }, cloud: { type: 'boolean' }, think: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      quant: { type: 'string' }, context: { type: 'string', default: '8192' }, port: { type: 'string', default: '8686' },
    } });
  } catch (err) { throw new Oops(err.message.split('. ')[0] + '. Try: velour --help'); }
  const { values: o, positionals: [cmd, ...rest] } = args;
  if (o.version) { const { default: p } = await import('../package.json', { with: { type: 'json' } }); return console.log(p.version); }
  if (!cmd || o.help || cmd === 'help') return console.log(HELP);
  const context = whole(o.context, 'context', 512, 1048576), port = whole(o.port, 'port', 1024, 65535);
  const need = () => { if (!rest.length) throw new Oops(`Which model? Try: velour ${cmd} qwen 9b`); return rest.join(' '); };

  if (cmd === 'run' && o.cloud) return cloud(rest);
  supported();
  const box = machine();

  if (cmd === 'check') {
    console.log(`${bold(box.chip)}\nMemory       ${Math.round(box.memory / 2 ** 30)} GB, about ${size(box.budget)} of it for models\nDisk free    ${size(box.disk)}`);
    const list = (await stash(box.budget)), ok = list.filter(m => m.fit === 'good' || m.fit === 'tight');
    console.log(`Stash        ${ok.length} of ${list.length} ready-to-run models fit this Mac`);
    if (ok[0]) console.log(`\nMost pulled that fits:\n  velour run ${ok[0].id}`);
    return;
  }
  if (cmd === 'list') {
    let list = await stash(box.budget);
    if (rest.length) list = matches(list, rest.join(' '));
    const shown = list.filter(m => o.all || m.fit === 'good' || m.fit === 'tight').slice(0, 30);
    if (!shown.length) return console.log(list.length ? 'Those are too big for this Mac. Add --all to see them.' : 'Nothing matches.');
    for (const m of shown) console.log(`${bold(m.id)}\n  ${dim(`${m.size || '?'} · ${m.bytes ? 'about ' + size(m.bytes) : 'size unknown'} · ${short(m.downloads)} pulls · `)}${m.fit === 'good' ? amber(FIT.good) : dim(FIT[m.fit])}`);
    return console.log(dim('\nMakers call these uncensored. Velour has not tested the local versions yet.'));
  }
  if (cmd === 'installed') {
    const list = await installed();
    return console.log(list.length ? list.map(m => `${bold(m.id)}\n  ${dim(`${size(m.bytes)} · ${m.quant || ''}`)}`).join('\n') : 'No models yet. Try: velour list');
  }
  if (cmd === 'rm') {
    const m = findInstalled(await installed(), need());
    if (!m) throw new Oops('That model is not on this Mac.');
    if (!await confirm(`Delete ${m.id} (${size(m.bytes)})?`, o.yes)) return;
    await remove(m); return console.log('Deleted.');
  }
  if (cmd === 'pull') { const m = await pull(need(), box, o); return console.log(`Ready. velour run ${m.id}`); }
  if (cmd === 'run' || cmd === 'serve') {
    need();
    // A last argument with spaces in it is the question: velour run qwen 9b "Say something true."
    const ask = cmd === 'run' && rest.length > 1 && /\s/.test(rest.at(-1)) ? rest.pop() : null;
    const name = rest.join(' ');
    const m = (!o.quant && findInstalled(await installed(), name)) || await pull(name, box, o);
    if (process.stdout.isTTY) process.stdout.write(dim('Starting...'));
    let s; try { s = await start(m.file, { context, think: o.think, ...(cmd === 'serve' ? { port } : {}) }); } finally { if (process.stdout.isTTY) process.stdout.write('\r\x1b[K'); }
    const end = () => { s.stop(); process.exit(0); };
    process.once('SIGTERM', end); process.once('SIGHUP', end);
    if (cmd === 'serve') {
      process.once('SIGINT', end);
      console.log(`${bold(m.id)} is running on this Mac only.\n\n  Address  ${s.url}\n  Key      ${s.key}\n\nIt speaks the chat completions format. Ctrl+C stops it.`);
      await new Promise(r => s.child.once('exit', r));
      throw new Oops('The model stopped.');
    }
    const target = { ...s, model: m.id };
    try { if (ask) await reply(target, [{ role: 'user', content: ask }]); else { console.log(bold(m.id)); await converse(target); } } finally { s.stop(); }
    return;
  }
  throw new Oops(`There is no command called ${safe(cmd)}. Try: velour --help`);
}

// The same chat against a hosted model. This one leaves the machine and spends credit.
async function cloud([model, ...words]) {
  const key = process.env.VELOUR_API_KEY;
  if (!key) throw new Oops('Make a key at https://velour.sh/keys and set it as VELOUR_API_KEY.');
  if (!model?.includes('/')) throw new Oops('Use the full id from https://velour.sh/models, for example thedrummer/cydonia-24b-v4.1');
  const target = { url: 'https://api.velour.sh/v1', key, model, whole: true };
  console.log(dim(`${safe(model)} is hosted. Messages go to Velour and use your credit.`));
  if (words.length) await reply(target, [{ role: 'user', content: words.join(' ') }]); else await converse(target);
}
