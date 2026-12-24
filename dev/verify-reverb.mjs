import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';

await test('Reverb setup keeps existing credentials private and changes only an empty local template', (t) => {
    const cwd = mkdtempSync(join(tmpdir(), 'elsewhere-reverb-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const env = join(cwd, '.env');
    const setup = () => spawnSync(process.execPath, [resolve('dev/reverb.mjs')], { cwd, encoding: 'utf8' });
    const source = readFileSync('.env.example', 'utf8').replace(
        /^APP_KEY=$/m,
        () => 'APP_KEY=' + randomBytes(32).toString('hex'),
    );
    for (const invalid of [
        source.replace('APP_ENV=local', 'APP_ENV=production'),
        source.replace('REVERB_APP_ID=', 'REVERB_APP_ID=existing'),
    ]) {
        writeFileSync(env, invalid);
        assert.notEqual(setup().status, 0);
        assert.ok(readFileSync(env, 'utf8') === invalid);
    }
    writeFileSync(env, source);
    const first = setup();
    assert.equal(first.status, 0);
    const generated = readFileSync(env, 'utf8');
    const values = parseEnv(generated);
    assert.equal(values.BROADCAST_CONNECTION, 'reverb');
    assert.ok(values.REVERB_APP_SECRET.length === 64);
    assert.ok(!first.stdout.includes(values.REVERB_APP_SECRET));
    assert.equal(setup().status, 0);
    assert.ok(readFileSync(env, 'utf8') === generated);
});
