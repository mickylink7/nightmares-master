import { createCloud } from '../../alpha-020-b06d2-rc/js/cloud-store.js';
import { firebaseConfig, masterUid } from '../../alpha-020-b06d2-rc/js/firebase-config.js';
import { CLOUD_APP_NAME, resolveEnvironment } from './environment.js';

const sdk = 'https://www.gstatic.com/firebasejs/13.4.0/';

async function loadSdk() {
    const [app, auth, database] = await Promise.all([
        import(sdk + 'firebase-app.js'), import(sdk + 'firebase-auth.js'), import(sdk + 'firebase-database.js'),
    ]);
    return [{ initializeApp: config => app.initializeApp(config, CLOUD_APP_NAME) }, auth, database];
}

export function connect(onSession, onState, onConnection, onError) {
    if (resolveEnvironment(location) !== 'campaign') throw Error('Origine non autorizzata');
    return createCloud(onSession, onState, onConnection, onError, loadSdk, firebaseConfig, masterUid);
}
