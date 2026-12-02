import { canonical } from '../../alpha-020-b06d2-rc/js/backup.js';

function documentState(raw, normalize) {
    const revision = raw?.revision ?? 0;
    if (!Number.isSafeInteger(revision) || revision < 0) throw Error('Revisione del registro non valida.');
    return { revision, data: normalize(raw?.data) };
}

function transition(raw, expected, mutate, normalize, project) {
    const current = documentState(raw, normalize);
    if (current.revision !== expected) {
        // Recognize a completed retry even if another writer has since advanced the revision.
        if (mutate(current.data) === null) return undefined;
        throw Error('Registro aggiornato da un’altra finestra. Rivedi i dati e riprova.');
    }
    const data = mutate(current.data);
    if (data === null) return undefined;
    const normalized = normalize(data);
    return { revision: current.revision+1,data:normalized,...project(normalized) };
}

export function worldStore(path, normalize, project, cloud, publicKey) {
    const key = 'nightmares-050-preview:' + path;
    const read = () => JSON.parse(localStorage.getItem(key));
    if (!cloud) return {
        watch(receive, error) {
            const refresh = () => {
                try { receive(documentState(read(), normalize)); } catch { error(); }
            };
            const onStorage = event => { if (!event.key || event.key === key) refresh(); };
            addEventListener('storage', onStorage);
            refresh();
            return () => removeEventListener('storage', onStorage);
        },
        write(expected, mutate) {
            return navigator.locks.request(key, () => {
                const next = transition(read(),expected,mutate,normalize,project);
                if (next) {
                    localStorage.setItem(key,JSON.stringify(next));
                    if(publicKey){
                        if(next.place)localStorage.setItem(publicKey,JSON.stringify(next.place));
                        else localStorage.removeItem(publicKey);
                    }
                }
                return documentState(next ?? read(),normalize);
            });
        },
    };
    const { sdk, db, ready } = cloud;
    const ref = sdk.ref(db,path);
    return {
        watch(receive, error) {
            return sdk.onValue(ref,snap => {
                try { receive(documentState(snap.val(),normalize)); } catch { error(); }
            },error);
        },
        async write(expected, mutate) {
            if (!ready()) throw Error('Connessione non pronta.');
            const prior = await sdk.get(ref);
            if (!transition(prior.val(),expected,mutate,normalize,project)) return documentState(prior.val(),normalize);
            let failure;
            let duplicate;
            const result = await sdk.runTransaction(ref,raw => {
                try {
                    if (!ready()) throw Error('Connessione non pronta.');
                    const next=transition(raw ?? prior.val(),expected,mutate,normalize,project);
                    duplicate=!next;
                    return next;
                } catch (error) {
                    failure=error;
                    return undefined;
                }
            },{applyLocally:false});
            if (failure) throw failure;
            if (!result.committed && !duplicate) throw Error('Salvataggio non confermato.');
            return documentState(result.snapshot.val(),normalize);
        },
    };
}

async function hash(data) {
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(data)));
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function makeWorldBackup(data,kind,realm) {
    const body={kind,realm,version:1,data};
    return { ...body, sha256:await hash(body) };
}
export async function loadWorldBackup(file,kind,realm,normalize) {
    if (!file || file.size>2*1024*1024) throw Error('Backup assente o troppo grande.');
    const { sha256, ...body }=JSON.parse(await file.text());
    if (body.kind!==kind || body.realm!==realm || body.version!==1 || sha256!==await hash(body)) {
        throw Error('Backup non compatibile o impronta non valida.');
    }
    return normalize(body.data);
}
