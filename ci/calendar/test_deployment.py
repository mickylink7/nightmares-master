"""Production and staging browser qualification with all network traffic intercepted."""
import argparse
import json
import mimetypes
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from project_deployment import MASTER, PLAYER, PROD, PROD_ORIGIN, PROFILE, STAGE, STAGE_ORIGIN, project_file
from test_browser import ROOT, backup, button, fixture


HOST = '/nightmares-master/'
LEGACY = 'player-200-b06d3-rc'
APP = "export const initializeApp=(config,name)=>({config,name});"
AUTH = """
let observer;
export const browserSessionPersistence={};
export function initializeAuth(app){ return {app,currentUser:null}; }
export const getAuth=app=>app.auth;
export function onAuthStateChanged(auth, fn){auth.app.auth=auth;observer=fn;queueMicrotask(()=>fn(null));}
export async function signInWithEmailAndPassword(auth){
    auth.currentUser={uid:auth.app.name.startsWith('master-')?'calendar-synthetic-master':'calendar-synthetic-player'};
    observer(auth.currentUser);return {user:auth.currentUser};
}
export function signOut(auth){auth.currentUser=null;observer(null);return Promise.resolve();}
"""
DB = """
export const forceWebSockets=()=>{};
export const getDatabase=app=>app;
export const ref=(_,path)=>path;
export function onValue(path, callback){
    const fixture={'.info/connected':true,'.info/serverTimeOffset':0,
        'campaign/v1/master':{schemaVersion:1,revision:2},
        'campaign/v1/master/bindings/calendar-synthetic-player':'calendar-synthetic-pg',
        'campaign/v1/master/players/calendar-synthetic-pg':{active:true,name:'PG sintetico',level:1,baseXp:0},
        'calendar/v1/clock':{date:146343}, 'calendar/v1':{revision:1,clock:{date:146343}}};
    let active=true;queueMicrotask(()=>{if(active)callback({val:()=>fixture[path]??null});});
    return ()=>{active=false;};
}
"""


def database(project):
    return f'{project}-default-rtdb.europe-west1.firebasedatabase.app'


def router(context, wrong_config=False):
    sdk_hits = []
    proxy_hits = []

    def serve(route):
        url = urlsplit(route.request.url)
        path = url.path
        origin = f'{url.scheme}://{url.netloc}'
        if url.hostname == 'www.gstatic.com':
            sdk_hits.append(path)
            body = {'firebase-app.js': APP, 'firebase-auth.js': AUTH, 'firebase-database.js': DB}.get(path.rsplit('/', 1)[-1])
            return route.fulfill(content_type='application/javascript', body=body) if body else route.abort()
        if url.hostname in {database(PROD), database(STAGE), 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com'}:
            proxy_hits.append(url.hostname)
            return route.fulfill(status=200, headers={'access-control-allow-origin': '*'}, body='{}')
        if origin not in {PROD_ORIGIN, STAGE_ORIGIN, 'https://candidate.example.invalid'} or not path.startswith(HOST):
            return route.abort()
        name = path.removeprefix(HOST)
        if name.endswith('/'):
            name += 'index.html'
        if '..' in name or name.split('/')[0] not in {MASTER, PLAYER, LEGACY, 'alpha-020-b06d2-rc'}:
            return route.abort()
        if name == 'alpha-020-b06d2-rc/js/firebase-config.js':
            project = STAGE if (origin == STAGE_ORIGIN) != wrong_config else PROD
            config = {'projectId': project, 'authDomain': project + '.firebaseapp.com',
                      'databaseURL': 'https://' + database(project), 'apiKey': 'AI' + 'za' + '0' * 35}
            body = 'export const firebaseConfig=' + json.dumps(config) + '; export const masterUid="calendar-synthetic-master";'
        elif (ROOT / name).is_file():
            assert name != 'alpha-020-b06d2-rc/js/firebase-config.js'
            if name.endswith('.png'):
                return route.fulfill(content_type='image/png', body=(ROOT / name).read_bytes())
            body = (ROOT / name).read_text(encoding='utf-8-sig')
            if origin == STAGE_ORIGIN:
                body = project_file(name, body)
                if name == 'alpha-020-b06d2-rc/js/cloud-store.js':
                    body = body.replace(PROD, STAGE)
        else:
            return route.abort()
        mime = 'application/javascript' if name.endswith(('.mjs', '.js')) else mimetypes.guess_type(name)[0]
        route.fulfill(content_type=(mime or 'application/octet-stream') + '; charset=utf-8', body=body)

    context.route('**/*', serve)
    return sdk_hits, proxy_hits


def login(page):
    page.get_by_label('Email', exact=True).fill('calendar-synthetic@example.invalid')
    page.get_by_label('Password', exact=True).fill('synthetic-fixture-only')
    button(page, 'Accedi').click()


def run(args):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chrome,
                                    args=['--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server'])

        realms = browser.new_context(service_workers='block', accept_downloads=True)
        sdk, calls = router(realms)
        for origin, target, opposite in ((PROD_ORIGIN, PROD, STAGE), (STAGE_ORIGIN, STAGE, PROD)):
            for kind, slug in (('master', MASTER), ('player', PLAYER)):
                page = realms.new_page()
                exact = origin + HOST + slug + '/'
                page.goto(exact + '?unexpected=1')
                result = page.evaluate(r"""async ([profile, realm, role]) => {
                    const {DEPLOYMENT, resolveDeployment, assertFirebaseConfig} = await import(profile);
                    const check = uri => resolveDeployment(new URL(uri), role);
                    assertFirebaseConfig(DEPLOYMENT);
                    return [DEPLOYMENT.name, ...['', 'index.html', '?preview=1', '#fragment', 'other.html']
                        .map(suffix => check(realm + suffix)), check(realm.replace('https://', 'http://')),
                        check(realm.replace('/nightmares-master/', '/wrong-repository/')),
                        check(realm.replace(/^https:\/\/[^/]+/, 'https://candidate.example.invalid'))];
                }""", [HOST + PROFILE, exact, kind])
                assert result == ['production' if target == PROD else 'staging', 'campaign', 'campaign', *['blocked'] * 6], result
                assert not sdk
                meta = page.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute('content')
                assert database(target) in meta and database(opposite) not in meta and 'wss://*' not in meta
                result = page.evaluate("""async ([allowed, denied]) => {
                    const violations=[];
                    addEventListener('securitypolicyviolation',e=>violations.push(e.blockedURI));
                    const test = address => fetch(address).then(r=>r.ok,()=>false);
                    const socket = address => new Promise(resolve=>{
                        const ws=new WebSocket(address);ws.onclose=()=>resolve();ws.onerror=()=>resolve();
                    });
                    await socket('wss://'+allowed+'/.ws');
                    await socket('wss://'+denied+'/.ws');
                    const outcomes=[await test('https://'+allowed+'/health'), await test('https://'+denied+'/health'),
                            await test('https://identitytoolkit.googleapis.com/health'),
                            await test('https://securetoken.googleapis.com/health')];
                    return {outcomes,violations};
                }""", [database(target), database(opposite)])
                assert result['outcomes'] == [True, False, True, True]
                assert any(uri.startswith('wss://' + database(opposite)) for uri in result['violations']), result
                assert not any(uri.startswith('wss://' + database(target)) for uri in result['violations']), result
                page.close()
        assert calls.count(database(PROD)) == calls.count(database(STAGE)) == 2, calls
        print('PASS | Origini, percorsi e parametri ammessi, CSP HTTPS/WSS isolata in entrambe le versioni', flush=True)

        mismatch = browser.new_context(service_workers='block')
        sdk_bad, _ = router(mismatch, wrong_config=True)
        for origin in (PROD_ORIGIN, STAGE_ORIGIN):
            page = mismatch.new_page()
            page.goto(origin + HOST + MASTER + '/')
            expect(page.locator('#login-status')).to_have_text('Configurazione cloud non disponibile.')
            page.goto(origin + HOST + PLAYER + '/')
            expect(page.locator('#campaign-status')).to_contain_text('Campagna non disponibile')
        assert not sdk_bad, sdk_bad
        print('PASS | Configurazione Firebase dell’altro ambiente rifiutata prima di contattare gli SDK', flush=True)

        for origin in (PROD_ORIGIN, STAGE_ORIGIN):
            page = realms.new_page()
            page.goto(origin + HOST + MASTER + '/')
            expect(page.locator('#login-status')).to_have_text('Accedi con l’account Master.')
            login(page)
            expect(page.locator('#master-calendar-date')).to_contain_text('Giorno 94')
            page.close()
            page = realms.new_page()
            page.goto(origin + HOST + PLAYER + '/index.html')
            login(page)
            expect(page.locator('#campaign-status')).to_contain_text('PG sintetico · Livello 1')
            expect(page.locator('#campaign-calendar [data-calendar-date]')).to_contain_text('Giorno 94')
            page.close()
        print('PASS | Entry point Master e associazione Player con protocolli Auth/RTDB simulati in entrambi gli ambienti', flush=True)

        old = realms.new_page()
        old.goto(PROD_ORIGIN + HOST + LEGACY + '/')
        login(old)
        expect(old.locator('#campaign-status')).to_contain_text('PG sintetico · Livello 1')
        legacy_key = old.evaluate('KEY')
        source = fixture(old, 'PG sintetico', 4)
        backup(old, source)
        button(old, 'Conferma importazione').click()
        expect(old.locator('.header .name')).to_have_text('PG sintetico')
        state = old.evaluate('S')
        new = realms.new_page()
        url = PROD_ORIGIN + HOST + PLAYER + '/'
        new.goto(url)
        login(new)
        expect(new.locator('.header .name')).to_have_text('PG sintetico')
        assert new.evaluate('KEY') == legacy_key and new.evaluate('S') == state == source['state']
        assert new.evaluate("""async () => {
            const manifest=await fetch('./manifest.webmanifest').then(r=>r.json());
            const directory=new URL('./',location.href).href;
            return new URL(manifest.scope,directory).href===directory
                && new URL(manifest.id,directory).href===directory
                && new URL(manifest.start_url,directory).href===directory+'index.html'
                && (await fetch('./sw.js').then(r=>r.text())).includes("self.registration.scope");
        }""")
        print('PASS | Scheda 06D3 con lo stesso account sullo stesso origin, manifest e scope PWA separati', flush=True)
        print(json.dumps({'PASS': 4, 'FAIL': 0, 'SKIPPED': 0, 'BLOCKED': 0}), flush=True)
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chrome', required=True)
    run(parser.parse_args())
