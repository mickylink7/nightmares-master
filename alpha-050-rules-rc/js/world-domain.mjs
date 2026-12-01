export const PRESSURE_PATH = 'pressure/v1';
export const PRICES_PATH = 'market/v1';
export const PREVIEW_PLACE = 'nightmares-world-050-place';
const ID = /^[a-zA-Z0-9_-]{1,80}$/;
const own = (map, key) => Object.hasOwn(map, key);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function check(ok, error = 'Dati del registro non validi.') {
    if (!ok) throw Error(error);
}
function integer(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
    check(Number.isSafeInteger(value) && value >= min && value <= max, 'Controlla i valori numerici.');
    return value;
}
function name(value, max = 100) {
    check(typeof value === 'string' && value.trim().length && value.trim().length <= max, 'Controlla il nome.');
    return value.trim();
}
function map(value = {}, validate) {
    check(record(value));
    return Object.fromEntries(Object.entries(value).map(([id, row]) => {
        check(ID.test(id) && id !== '__proto__' && id !== 'constructor' && id !== 'prototype');
        return [id, validate(row)];
    }));
}

function circle(value) {
    check(record(value) && typeof value.failed === 'boolean');
    const capacity = integer(value.capacity, 1);
    const load = integer(value.load, 0, capacity);
    check(!value.failed || load === 0);
    return { capacity, load, failed: value.failed, compromised: value.compromised === true };
}
function place(value) {
    check(record(value));
    return { label: name(value.label), pressure: value.pressure == null ? null : integer(value.pressure),
        circles: map(value.circles, circle), note: typeof value.note === 'string' ? value.note.slice(0,500) : '' };
}
function entry(value) {
    check(record(value) && ID.test(value.place) && typeof value.kind === 'string');
    return { at: integer(value.at, 1), place: value.place, kind: name(value.kind, 40), ambient: integer(value.ambient ?? 0),
        confined: integer(value.confined ?? 0) };
}
export function normalizePressure(value) {
    value ??= {};
    check(record(value));
    const places = map(value.places, place);
    const current = value.current ?? '';
    check(current === '' || own(places, current));
    const history = map(value.history, entry);
    check(Object.values(history).every(event => own(places,event.place)));
    return { places, current, history };
}
export const currentLabel = state => state.places[state.current]?.label || '';

export function pressureCommand(raw, operation) {
    const state = normalizePressure(raw);
    const { id, kind, at, placeId, circleId } = operation;
    check(ID.test(id) && ID.test(placeId));
    if (own(state.history, id)) return null;
    const event = { at: integer(at, 1), place: placeId, kind, ambient: 0, confined: 0 };
    if (kind === 'seed') {
        check(!Object.keys(state.places).length && !Object.keys(state.history).length, 'Usa il seed solo su un registro vuoto.');
        const added = normalizePressure(operation.state);
        check(Object.keys(added.places).length > 0 && !Object.keys(added.history).length && own(added.places,placeId));
        return { ...added, history: { [id]: event } };
    }
    const selected = state.places[placeId];
    if (kind === 'add') {
        check(!selected,'Località già registrata.');
        state.places[placeId] = place({ label: operation.label, pressure: 0 });
    } else {
        check(selected,'Località non disponibile.');
        const item = circleId && selected.circles[circleId];
        const ambient = amount => {
            if (!amount) return;
            check(selected.pressure !== null,'Definisci prima la Pressione numerica di questo luogo.');
            selected.pressure = integer(selected.pressure + amount);
            event.ambient = amount;
        };
        switch (kind) {
        case 'current': state.current = placeId; break;
        case 'pressure': selected.pressure = integer(operation.amount); break;
        case 'note':
            check(typeof operation.note === 'string' && operation.note.length <= 500);
            selected.note = operation.note; break;
        case 'circle':
            check(ID.test(circleId) && !item);
            selected.circles[circleId] = circle({ capacity: operation.amount, load: 0, failed: false }); break;
        case 'load':
            check(item && !item.failed,'Cerchio non attivo.');
            item.load = integer(operation.amount,0,item.capacity); break;
        case 'cast': {
            check(!circleId || item && !item.failed,'Cerchio non attivo.');
            const imprint = Math.max(1,integer(operation.amount));
            const confined = item ? Math.min(imprint,item.capacity-item.load) : 0;
            ambient(imprint-confined);
            if (item) item.load += confined;
            event.confined = confined;
            break;
        }
        case 'fail':
            check(item && !item.failed,'Cerchio già ceduto o assente.');
            ambient(item.load);
            item.load = 0;
            item.failed = true;
            break;
        case 'restore':
            check(item && item.failed,'Cerchio non ceduto.');
            item.failed = false;
            break;
        default: throw Error('Operazione sconosciuta.');
        }
    }
    state.history[id] = event;
    return state;
}

export const priceCategories = ['Armi e munizioni','Armature e scudi','Equipaggiamento','Alchimia','Strumenti',
    'Abbigliamento','Vitto e alloggio','Trasporti','Prestazioni','Cure','Magia','Beni commerciali'];
const availability = ['Da verificare','Disponibile','Non disponibile'];
export function normalizeMarket(value) {
    value ??= {};
    check(record(value));
    const entries = map(value.entries, row => {
        check(record(row));
        const optional = (field,max) => {
            const item = row[field] ?? '';
            check(typeof item==='string' && item.length<=max);
            return item.trim();
        };
        const category = optional('category',40);
        const status = optional('status',32);
        const label = optional('label',100);
        check(!category || priceCategories.includes(category));
        check(!status || availability.includes(status));
        check(!row.homebrew || Boolean(label && category));
        return { homebrew:row.homebrew===true,label,category,price:optional('price',65),note:optional('note',500),
            status,favorite:row.favorite===true };
    });
    return { entries };
}

export function priceKey(value) {
    const parsed = /^(\d+(?:[.,]\d+)*)\s+(cp|sp|gp|pp|mr|ma|mo|mp)(?:\s+(?:per |al |a |\/).+)?$/i.exec(value.trim());
    if (!parsed) return null;
    const currency = parsed[2].toLowerCase();
    const english = ['cp','sp','gp','pp'].includes(currency);
    const raw = english ? parsed[1].replace(/,/g,'') : parsed[1].replace(/\./g,'').replace(',','.');
    const factor = {cp:1,mr:1,sp:10,ma:10,gp:100,mo:100,pp:1000,mp:1000}[currency];
    return Number(raw)*factor;
}
