import readline from 'node:readline';
import { amber, dim, Oops, safe } from './ui.js';

// Sends a thread and prints the reply as it arrives. Returns the full text.
export async function reply(target, messages, signal) {
  let res;
  try {
    res = await fetch(target.url + '/chat/completions', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${target.key}` },
      body: JSON.stringify({ model: target.model, messages, stream: !target.whole }),
    });
  } catch (err) { if (signal?.aborted) return ''; throw new Oops('The model stopped answering.'); }
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new Oops(safe(j?.error?.message || `The model answered with an error (${res.status}).`));
  }
  if (target.whole) {
    const text = (await res.json()).choices?.[0]?.message?.content || '';
    process.stdout.write(safe(text) + '\n');
    return text;
  }
  let text = '', buf = '', thinking = false, ended = '';
  const dec = new TextDecoder(), tty = process.stdout.isTTY;
  const unthink = () => { if (thinking) { process.stdout.write('\r\x1b[K'); thinking = false; } };
  try {
    for await (const c of res.body) {
      buf += dec.decode(c, { stream: true });
      for (let n; (n = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, n).trim(); buf = buf.slice(n + 1);
        if (!line.startsWith('data:') || line.endsWith('[DONE]')) continue;
        let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.error) throw new Oops(safe(j.error.message || 'The model stopped with an error.'));
        const d = j.choices?.[0]?.delta || {};
        ended = j.choices?.[0]?.finish_reason || ended;
        if (!text && d.content) d.content = d.content.trimStart();
        if (d.reasoning_content && !text && !thinking && tty) { process.stdout.write(dim('Thinking...')); thinking = true; }
        if (d.content) { unthink(); text += d.content; process.stdout.write(safe(d.content)); }
      }
    }
  } catch (err) { unthink(); if (!signal?.aborted) throw err.friendly ? err : new Oops('The model stopped partway.'); }
  unthink();
  process.stdout.write('\n');
  if (signal?.aborted) return text;
  if (ended === 'length') console.log(dim('The model ran out of room. Start over with /clear, or give it more with --context.'));
  else if (!text) console.log(dim('The model gave no answer. Try again or ask it another way.'));
  return text;
}

export function converse(target) {
  console.log(dim('Say anything. /clear starts over, /bye leaves, Ctrl+C stops a reply.\n'));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: amber('> ') });
  let thread = [], busy = null;
  return new Promise(resolve => {
    rl.on('SIGINT', () => { if (busy) busy.abort(); else rl.close(); });
    rl.on('close', () => { busy?.abort(); resolve(); });
    rl.on('line', async line => {
      const text = line.trim();
      if (busy) return;
      if (text === '/bye' || text === '/exit') return rl.close();
      if (text === '/clear') { thread = []; console.log(dim('Started over.')); return rl.prompt(); }
      if (!text) return rl.prompt();
      busy = new AbortController();
      thread.push({ role: 'user', content: text });
      try {
        const answer = await reply(target, thread, busy.signal);
        if (answer) thread.push({ role: 'assistant', content: answer }); else thread.pop();
      } catch (err) { thread.pop(); console.log(err.friendly ? err.message : 'Something went wrong.'); }
      busy = null;
      console.log(); rl.prompt();
    });
    rl.prompt();
  });
}
