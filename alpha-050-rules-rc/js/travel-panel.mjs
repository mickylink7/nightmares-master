import { travelDataset } from './travel-data.mjs';
import { calculateRoute } from './travel-domain.mjs';

const names = new Map(travelDataset.nodes.map(({ id, name }) => [id, name]));
const locations = [...names].sort((a, b) => a[1].localeCompare(b[1], 'it'));
const modes = { walking: 'A piedi', horse: 'A cavallo', cart: 'Carro', caravan: 'Carovana', custom: 'Personalizzata' };
const errors = {
    INVALID_REQUEST: 'Controlla la partenza, la destinazione e le tappe.',
    UNKNOWN_LOCATION: 'Scegli una località valida in ogni selettore.',
    INVALID_TRAVEL_RATE: 'Inserisci una percorrenza in km/giorno maggiore di zero.',
    INVALID_MERIDIEN_ACCESS: 'Scegli uno degli accessi indicati per Meridien.',
    MERIDIEN_RETURN_REQUIRED: 'Meridien non può essere utilizzata come luogo di transito. È necessario ritornare attraverso lo stesso accesso utilizzato all’andata.',
    NO_ROUTE: 'Nessun itinerario disponibile per le tappe indicate.',
    DURATION_OUT_OF_RANGE: 'La percorrenza è troppo bassa per calcolare la durata. Inserisci un valore più alto.',
};
const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const km = value => number.format(value) + ' km';
const days = value => number.format(value) + (value === 1 ? ' giorno di viaggio' : ' giorni di viaggio');

function time(minutes) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const parts = [];
    if (hours) parts.push(hours === 1 ? '1 ora' : hours + ' ore');
    if (rest) parts.push(rest === 1 ? '1 minuto' : rest + ' minuti');
    return parts.join(' e ') || '0 minuti';
}

function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function button(text, onClick) {
    const element = node('button', text);
    element.type = 'button';
    element.addEventListener('click', onClick);
    return element;
}

function field(title, control, id) {
    const label = node('label', undefined, 'travel-field');
    const caption = node('span', title, 'muted');
    caption.id = id;
    control.setAttribute('aria-labelledby', id);
    label.append(caption, control);
    return label;
}

function locationOptions(select, options, placeholder) {
    const initial = node('option', placeholder);
    initial.value = '';
    select.replaceChildren(initial, ...options.map(([id, name]) => {
        const option = node('option', name);
        option.value = id;
        return option;
    }));
}

function locationSelect() {
    const select = node('select');
    locationOptions(select, locations, 'Scegli località');
    return select;
}

function metric(title, value) {
    const item = node('div');
    item.append(node('dt', title, 'muted'), node('dd', value));
    return item;
}

function routeSummary(route) {
    const content = document.createDocumentFragment();
    const figures = node('dl', undefined, 'travel-figures');
    const hasLandDuration = route.landDistanceKm > 0 || !route.monorailMinutes;
    const duration = metric('Durata stimata', hasLandDuration
        ? days(route.landTravelDays) : time(route.monorailMinutes) + ' di monorotaia');
    if (route.landDistanceKm && route.monorailMinutes) {
        duration.append(node('dd', '+ ' + time(route.monorailMinutes) + ' di monorotaia', 'travel-duration-extra'));
    }
    figures.append(metric('Distanza complessiva', km(route.totalDistanceKm)), duration);
    content.append(figures);

    if (route.landDistanceKm && route.monorailDistanceKm) {
        const bar = node('div', undefined, 'travel-distance-bar');
        bar.setAttribute('aria-hidden', 'true');
        for (const segment of route.segments) {
            const part = node('span', undefined, segment.type === 'monorail' ? 'travel-rail' : 'travel-land');
            part.style.flexGrow = segment.distanceKm;
            bar.append(part);
        }
        const legend = node('div', undefined, 'travel-distance-labels muted');
        legend.append(node('span', 'Terrestre · ' + km(route.landDistanceKm)),
            node('span', 'Monorotaia · ' + km(route.monorailDistanceKm)));
        content.append(bar, legend);
    }
    return content;
}

function routeDetails(route, waypoints) {
    const content = document.createDocumentFragment();
    if (route.monorailMinutes) {
        const movement = route.segments.reduce((sum, segment) => sum + segment.monorailMovementMinutes, 0);
        const stops = route.monorailMinutes - movement;
        const rail = node('section', undefined, 'travel-monorail');
        rail.append(node('strong', 'Ponte delle Origini — Monorotaia'),
            node('p', [km(route.monorailDistanceKm), time(movement) + ' di movimento',
                stops ? time(stops) + ' di sosta tecnica' : '', time(route.monorailMinutes) + ' complessive']
                .filter(Boolean).join(' · '), 'muted'));
        content.append(rail);
    }

    const manual = new Set();
    let waypointIndex = 0;
    for (const waypoint of waypoints) {
        if (route.itinerary[waypointIndex] !== waypoint) {
            waypointIndex = route.itinerary.indexOf(waypoint, waypointIndex + 1);
        }
        if (waypointIndex >= 0) manual.add(waypointIndex);
    }

    const list = node('ol', undefined, 'travel-itinerary');
    route.itinerary.forEach((place, index) => {
        const segment = route.segments[index];
        const item = node('li');
        const title = node('div', undefined, 'travel-step');
        title.append(node('strong', names.get(place)));
        if (manual.has(index)) title.append(node('span', 'Tappa manuale', 'travel-manual'));
        item.append(title);

        if (segment) {
            const rail = segment.type === 'monorail';
            const type = rail ? 'Monorotaia' : segment.type === 'restricted-land' ? 'Accesso vincolato' : 'Terrestre';
            const description = node('div', undefined, rail ? 'travel-leg travel-rail' : 'travel-leg travel-land');
            if (segment.technicalStopMinutes) {
                description.append(node('p', 'Sosta tecnica · ' + time(segment.technicalStopMinutes), 'travel-stop'));
            }
            description.append(node('p', type + ' · ' + km(segment.distanceKm) + ' · '
                + (rail ? time(segment.monorailMovementMinutes) : days(segment.landTravelDays))));
            item.append(description);
        } else {
            item.append(node('p', route.segments.length ? 'Destinazione raggiunta' : 'Partenza e destinazione coincidono.', 'muted'));
        }
        list.append(item);
    });
    content.append(list);
    return content;
}

export function mountTravelPanel(root, routeIcon) {
    root.classList.add('panel', 'travel-panel');
    const title = node('h1', undefined, 'travel-title');
    title.append(routeIcon, node('span', 'Viaggi e percorsi'));

    const origin = locationSelect();
    const destination = locationSelect();
    const reverse = button('⇄', () => {
        [origin.value, destination.value] = [destination.value, origin.value];
        waypointList.append(...Array.from(waypointList.children).reverse());
        access.value = '';
        updateWaypoints();
        render();
    });
    reverse.className = 'travel-reverse';
    reverse.setAttribute('aria-label', 'Inverti partenza, destinazione e tappe');
    reverse.title = 'Inverti itinerario';
    const endpoints = node('div', undefined, 'travel-endpoints');
    endpoints.append(field('Partenza', origin, 'travel-origin-label'), reverse, field('Destinazione', destination, 'travel-destination-label'));

    const waypointList = node('ol', undefined, 'travel-waypoints');
    let waypointSequence = 0;
    const waypointTools = node('div', undefined, 'travel-waypoint-tools');
    const add = button('Aggiungi tappa', () => {
        const row = node('li');
        const select = locationSelect();
        const label = field('', select, 'travel-waypoint-label-' + (++waypointSequence));
        const move = direction => {
            if (direction === 'up' && row.previousElementSibling) row.previousElementSibling.before(row);
            if (direction === 'down' && row.nextElementSibling) row.nextElementSibling.after(row);
            updateWaypoints();
            const moveButton = direction === 'up' ? up : down;
            (moveButton.disabled ? select : moveButton).focus();
            render();
        };
        const actions = node('div', undefined, 'travel-waypoint-actions');
        const up = button('↑', () => move('up'));
        const down = button('↓', () => move('down'));
        const remove = button('Rimuovi', () => {
            const next = row.nextElementSibling || row.previousElementSibling;
            row.remove();
            updateWaypoints();
            (next?.querySelector('select') || add).focus();
            render();
        });
        actions.append(up, down, remove);
        row.append(label, actions);
        waypointList.append(row);
        updateWaypoints();
        select.focus();
        render();
    });
    const clear = button('Elimina tutte le tappe', () => {
        waypointList.replaceChildren();
        updateWaypoints();
        add.focus();
        render();
    });
    waypointTools.append(add, clear);

    const rates = node('fieldset', undefined, 'travel-rates');
    rates.append(node('legend', 'Modalità di viaggio', 'muted'));
    for (const [mode, title] of Object.entries(modes)) {
        const input = node('input');
        input.type = 'radio';
        input.name = 'travel-mode';
        input.value = mode;
        input.checked = mode === 'walking';
        const label = node('label');
        const speed = travelDataset.landRatesKmPerDay[mode];
        label.append(input, node('span', speed ? title + ' · ' + km(speed) + '/giorno' : title));
        rates.append(label);
    }
    const custom = node('input');
    custom.type = 'number';
    custom.step = 'any';
    custom.inputMode = 'decimal';
    custom.setAttribute('aria-describedby', 'travel-feedback');
    const customField = field('Percorrenza personalizzata (km/giorno)', custom, 'travel-custom-label');
    customField.classList.add('travel-custom');
    rates.append(customField);

    const access = node('select');
    access.setAttribute('aria-describedby', 'travel-feedback');
    const accessField = field('Da quale accesso avete raggiunto Meridien?', access, 'travel-access-label');
    accessField.classList.add('travel-access');

    const feedback = node('p', undefined, 'travel-feedback');
    feedback.id = 'travel-feedback';
    feedback.setAttribute('role', 'status');
    const results = node('section', undefined, 'travel-results');
    results.setAttribute('aria-label', 'Risultato itinerario');
    const overview = node('div', undefined, 'travel-overview');
    const detail = node('details', undefined, 'travel-detail');
    detail.open = true;
    const detailContent = node('div', undefined, 'travel-detail-content');
    detail.append(node('summary', 'Dettaglio itinerario'), detailContent);
    const restriction = node('p', undefined, 'travel-restriction');
    results.append(overview, detail, restriction);
    const announcement = node('p', undefined, 'sr');
    announcement.setAttribute('role', 'status');
    const footer = node('div', undefined, 'travel-footer');
    const reset = button('Azzera simulazione', () => {
        origin.value = destination.value = access.value = custom.value = '';
        rates.querySelector('[value=walking]').checked = true;
        waypointList.replaceChildren();
        detail.open = true;
        updateWaypoints();
        render();
        origin.focus();
    });
    footer.append(node('p', 'Il calcolo non modifica il calendario.', 'muted'), reset);

    function updateWaypoints() {
        const rows = Array.from(waypointList.children);
        clear.hidden = rows.length === 0;
        rows.forEach((row, index) => {
            const label = 'Tappa ' + (index + 1);
            row.querySelector('label span').textContent = label;
            const [up, down, remove] = row.querySelectorAll('button');
            up.disabled = index === 0;
            down.disabled = index === rows.length - 1;
            up.setAttribute('aria-label', 'Sposta ' + label.toLowerCase() + ' in alto');
            down.setAttribute('aria-label', 'Sposta ' + label.toLowerCase() + ' in basso');
            remove.setAttribute('aria-label', 'Rimuovi ' + label.toLowerCase());
        });
    }

    function showFeedback(message, invalid = false) {
        feedback.textContent = message;
        feedback.hidden = !message;
        feedback.classList.toggle('error', invalid);
    }

    function render() {
        const mode = rates.querySelector('input:checked').value;
        const waypoints = Array.from(waypointList.querySelectorAll('select'), select => select.value);
        customField.hidden = mode !== 'custom';
        custom.removeAttribute('aria-invalid');
        accessField.hidden = true;
        reverse.disabled = !origin.value && !destination.value;
        results.hidden = true;
        overview.replaceChildren();
        detailContent.replaceChildren();
        restriction.replaceChildren();
        announcement.textContent = '';
        if (!origin.value || !destination.value || waypoints.includes('')) {
            showFeedback(!origin.value || !destination.value
                ? 'Scegli partenza e destinazione.' : 'Scegli una località per ogni tappa.');
            return;
        }

        const request = { origin: origin.value, destination: destination.value, waypoints, mode,
            customKmPerDay: custom.valueAsNumber };
        let route = calculateRoute(request);
        if (route.code === 'MERIDIEN_ACCESS_REQUIRED') {
            const previousMeridienAccess = access.value;
            locationOptions(access, route.alternatives.map(({ previousMeridienAccess: id }) => [id, names.get(id)]),
                'Scegli l’accesso precedente');
            access.value = previousMeridienAccess;
            accessField.hidden = false;
            if (!access.value) {
                showFeedback('Indica l’accesso precedente per completare il calcolo.');
                return;
            }
            route = calculateRoute({ ...request, previousMeridienAccess: access.value });
        } else if (route.ok || route.code === 'MERIDIEN_RETURN_REQUIRED') {
            access.value = '';
        }

        if (!route.ok) {
            if (mode === 'custom' && ['INVALID_TRAVEL_RATE', 'DURATION_OUT_OF_RANGE'].includes(route.code)) {
                custom.setAttribute('aria-invalid', 'true');
            }
            showFeedback(errors[route.code] || errors.INVALID_REQUEST, true);
            return;
        }

        showFeedback('');
        overview.append(routeSummary(route));
        detailContent.append(routeDetails(route, waypoints));
        const last = route.segments.at(-1);
        if (last?.to === 'meridien') {
            restriction.textContent = 'Accesso a Meridien via ' + names.get(last.from)
                + '. Il ritorno deve passare dallo stesso accesso.';
        }
        restriction.hidden = !restriction.textContent;
        results.hidden = false;
        announcement.textContent = overview.textContent;
    }

    origin.addEventListener('change', () => { access.value = ''; });
    root.addEventListener('change', render);
    custom.addEventListener('input', render);
    root.append(title, endpoints, waypointList, waypointTools, rates, accessField, feedback, results, announcement, footer);
    updateWaypoints();
    render();
}
