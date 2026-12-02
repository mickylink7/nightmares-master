import { createCloud } from '../../alpha-020-b06d2-rc/js/cloud-store.js';
import { firebaseConfig, masterUid } from '../../alpha-020-b06d2-rc/js/firebase-config.js';
import { CLOUD_APP_NAME, resolveEnvironment } from './environment.js';
import { cloudCombat } from './combat-store.mjs';
import { cloudCalendar } from './calendar-store.js';
import { assertFirebaseConfig } from '../../player-050-rules-rc/deployment.mjs';

const sdk = 'https://www.gstatic.com/firebasejs/13.4.0/';

export async function connect(onSession, onState, onConnection, onError) {
    if (resolveEnvironment(location) !== 'campaign') throw Error('Origine non autorizzata');
    assertFirebaseConfig(firebaseConfig);
    const [app, auth, database] = await Promise.all([
        import(sdk + 'firebase-app.js'), import(sdk + 'firebase-auth.js'), import(sdk + 'firebase-database.js'),
    ]);
    let instance;
    let connected = false;
    const initializeApp = config => {
        instance = app.initializeApp(config, CLOUD_APP_NAME);
        return instance;
    };
    const ready = () => connected && auth.getAuth(instance).currentUser?.uid === masterUid && navigator.onLine;
    const session = ok => {
        if (!ok) { onSession(false); return; }
        const db = database.getDatabase(instance);
        onSession(true, cloudCalendar(database, db, ready), cloudCombat(database, db, ready), { sdk:database, db, ready });
    };
    const connection = ok => {
        connected = ok;
        onConnection(ok);
    };
    return createCloud(session, onState, connection, onError, () => [{ initializeApp }, auth, database],
        firebaseConfig, masterUid);
}
