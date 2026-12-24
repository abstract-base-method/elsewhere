import { randomBytes } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { parseEnv } from 'node:util';

const path = '.env';
if (!lstatSync(path).isFile()) throw Error('Expected a regular .env file. Run cargo run -- key:generate first.');
const source = readFileSync(path, 'utf8');
const current = parseEnv(source);
if (current.APP_ENV !== 'local' || !current.APP_KEY) {
    throw Error('This command requires a local environment with an application key.');
}
const slots = ['REVERB_APP_ID', 'REVERB_APP_KEY', 'REVERB_APP_SECRET'];
if (current.BROADCAST_CONNECTION === 'reverb' && slots.every((name) => current[name])) {
    console.log('Reverb is already configured.');
} else {
    if (current.BROADCAST_CONNECTION !== 'discard' || slots.some((name) => current[name] !== '')) {
        throw Error('Existing or partial configuration. Review .env manually.');
    }
    const output = source
        .replace(/^BROADCAST_CONNECTION=discard$/m, 'BROADCAST_CONNECTION=reverb')
        .replace(
            /^REVERB_APP_(ID|KEY|SECRET)=$/gm,
            (_, name) => 'REVERB_APP_' + name + '=' + randomBytes(32).toString('hex'),
        );
    const check = parseEnv(output);
    if (check.BROADCAST_CONNECTION !== 'reverb' || slots.some((name) => !check[name])) {
        throw Error('Unrecognized local template. Review .env manually.');
    }
    chmodSync(path, 0o600);
    writeFileSync(path, output);
    console.log('Enabled local Reverb. Restart the app and rebuild Vite assets.');
}
