import { canonical } from '../../alpha-020-b06d2-rc/js/backup.js';
import { assertNpcSize, normalizeEntries } from './npc-domain.mjs';

const kind = 'nightmares-master-npcs';
const version = 1;

async function digest(body) {
    const text = canonical(body);
    assertNpcSize(text);
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

export async function makeNpcBackup(entries, realm, now = new Date()) {
    if (typeof realm !== 'string' || !realm) throw Error('Ambiente del backup PNG non valido.');
    const body = { kind, version, realm, exportedAt: now.toISOString(), entries: normalizeEntries(entries) };
    const text = JSON.stringify({ ...body, sha256: await digest(body) });
    assertNpcSize(text);
    return text;
}

export async function parseNpcBackup(text, realm) {
    assertNpcSize(text);
    let incoming;
    try { incoming = JSON.parse(text); }
    catch { throw Error('Il file non è un JSON valido.'); }
    const keys = ['kind', 'version', 'realm', 'exportedAt', 'entries', 'sha256'];
    if (!incoming || typeof incoming !== 'object' || Object.keys(incoming).length !== keys.length ||
        keys.some(key => !Object.hasOwn(incoming, key)) || incoming.kind !== kind || incoming.version !== version ||
        typeof realm !== 'string' || !realm || incoming.realm !== realm) {
        throw Error('Formato, versione o ambiente del backup PNG incompatibile.');
    }
    const { sha256, ...body } = incoming;
    if (typeof body.exportedAt !== 'string' || !Number.isFinite(Date.parse(body.exportedAt)) ||
        new Date(body.exportedAt).toISOString() !== body.exportedAt ||
        typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256) || sha256 !== await digest(body)) {
        throw Error('Data o impronta SHA-256 del backup non valida.');
    }
    return { exportedAt: body.exportedAt, entries: normalizeEntries(body.entries) };
}