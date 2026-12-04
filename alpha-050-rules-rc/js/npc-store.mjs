import { NPC_PATH, nextNpcDocument, npcDocumentForStorage, readNpcDocument } from './npc-domain.mjs';

export class NpcConflict extends Error {
    constructor(state) {
        super('Il registro è cambiato in un’altra finestra. Rivedi i dati aggiornati prima di confermare di nuovo.');
        this.state = state;
    }
}

export function createNpcStore(cloud) {
    function requireAccess() {
        if (!cloud.ready()) throw Error('Sessione privata non disponibile.');
    }
    async function read() {
        requireAccess();
        const raw = await cloud.read(NPC_PATH);
        requireAccess();
        return readNpcDocument(raw);
    }
    return {
        read,
        watch(changed, error) {
            requireAccess();
            return cloud.watch(NPC_PATH + '/revision', changed, error);
        },
        async write(expected, kind, change) {
            const current = await read();
            if (current.revision !== expected) throw new NpcConflict(current);
            const next = nextNpcDocument(current, change(current.entries), kind);
            const raw = npcDocumentForStorage(next);
            requireAccess();
            try {
                await cloud.update({ [NPC_PATH]: raw });
            } catch {
                // A failed HTTP exchange may follow a committed PATCH. Never replay it here.
                const observed = await read().catch(() => null);
                requireAccess();
                if (observed?.revision === next.revision && observed.mutation.id === next.mutation.id) return observed;
                if (observed && observed.revision !== expected) throw new NpcConflict(observed);
                throw Error('Salvataggio non confermato. Aggiorna il registro e verifica l’esito prima di riprovare.');
            }
            requireAccess();
            return next;
        },
    };
}