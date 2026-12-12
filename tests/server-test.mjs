// Verify the built page over loopback without opening the device or the normal server port.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';

const html = await readFile(new URL('../借雨见鲸.html', import.meta.url));
const script = fileURLToPath(new URL('../serve.mjs', import.meta.url));
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const {port} = probe.address();
await new Promise(resolve => probe.close(resolve));
const url = 'http://127.0.0.1:' + port;
const child = spawn(process.execPath, [script, '--port', String(port), '--check'], {
  windowsHide: true, stdio: ['ignore', 'pipe', 'inherit']
});
const exit = once(child, 'exit');
try {
  const result = await Promise.race([
    once(child.stdout, 'data', {signal: AbortSignal.timeout(5000)}),
    exit
  ]);
  assert(Buffer.isBuffer(result[0]), 'Local server exited before accepting requests');
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-whale-pico'), 'false');
  assert.equal(response.headers.get('x-whale-check'), 'true');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), html);
  assert.equal((await fetch(url + '/check?stage=stereo')).status, 204);
  assert.equal((await fetch(url + '/check?stage=other')).status, 400);
  assert.equal((await fetch(url + '/main.mjs')).status, 404);
  assert.equal((await fetch(url, {method: 'POST'})).status, 405);
  console.log('Loopback server OK on temporary port', port);
} finally {
  if (child.exitCode === null) child.kill();
  await exit;
}
