import { travelDataset } from './travel-data.mjs';

const MERIDIEN = 'meridien';
const { nodes, connections, landRatesKmPerDay, monorailStop } = travelDataset;
const adjacency = new Map(nodes.map(({ id }) => [id, []]));
for (const connection of connections) {
    const { from, to } = connection;
    adjacency.get(from).push(connection);
    adjacency.get(to).push({ ...connection, from: to, to: from });
}
const meridienAccesses = adjacency.get(MERIDIEN).map(({ to }) => to).sort();

function failure(code) {
    return { ok: false, code };
}

function shortestLeg(origin, destination, meridienAccess) {
    const pending = [{ node: origin, distanceKm: 0, segments: [] }];
    const visited = new Set();

    while (pending.length) {
        pending.sort((left, right) => {
            const byDistance = left.distanceKm - right.distanceKm;
            if (byDistance || left.node === right.node) return byDistance;
            return left.node < right.node ? -1 : 1;
        });
        const { node, distanceKm, segments } = pending.shift();

        if (visited.has(node)) continue;
        if (node === destination) return segments;
        visited.add(node);
        if (node === MERIDIEN && node !== origin) continue;

        for (const edge of adjacency.get(node)) {
            if (visited.has(edge.to)) continue;
            if (meridienAccess !== undefined
                && ((edge.from === MERIDIEN && edge.to !== meridienAccess)
                    || (edge.to === MERIDIEN && edge.from !== meridienAccess))) continue;

            pending.push({
                node: edge.to,
                distanceKm: distanceKm + edge.distanceKm,
                segments: [...segments, edge],
            });
        }
    }

    return null;
}

function simulate(stops, speed, previousMeridienAccess) {
    const edges = [];
    for (let index = 1; index < stops.length; index += 1) {
        const from = stops[index - 1];
        const to = stops[index];
        let access;

        if (from === MERIDIEN) {
            access = edges.length ? edges.at(-1).from : previousMeridienAccess;
        } else if (to === MERIDIEN) {
            // An explicit return waypoint selects the entry for this visit.
            access = stops[index + 1];
        }

        const leg = shortestLeg(from, to, access);
        if (!leg) return failure('NO_ROUTE');
        edges.push(...leg);
    }

    let totalDistanceKm = 0;
    let monorailDistanceKm = 0;
    let monorailMinutes = 0;
    const segments = edges.map(({ from, to, type, distanceKm, movementMinutes = 0 }, index) => {
        const previous = edges[index - 1];
        const isMonorail = type === 'monorail';
        const technicalStopMinutes = isMonorail && from === monorailStop.nodeId
            && previous?.type === 'monorail' && previous.from !== to
            ? monorailStop.minutes : 0;
        const segmentMonorailMinutes = movementMinutes + technicalStopMinutes;

        totalDistanceKm += distanceKm;
        if (isMonorail) monorailDistanceKm += distanceKm;
        monorailMinutes += segmentMonorailMinutes;

        return {
            from, to, type, distanceKm,
            landTravelDays: isMonorail ? 0 : distanceKm / speed,
            monorailMovementMinutes: movementMinutes,
            technicalStopMinutes,
            monorailMinutes: segmentMonorailMinutes,
        };
    });
    const landDistanceKm = totalDistanceKm - monorailDistanceKm;
    const landTravelDays = landDistanceKm / speed;
    if (!Number.isFinite(landTravelDays)) return failure('DURATION_OUT_OF_RANGE');

    return {
        ok: true,
        itinerary: [stops[0], ...edges.map(({ to }) => to)],
        segments,
        totalDistanceKm,
        landDistanceKm,
        monorailDistanceKm,
        landTravelDays,
        monorailMinutes,
    };
}

export function calculateRoute(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
        return failure('INVALID_REQUEST');
    }
    const {
        origin, destination, waypoints = [], mode = 'walking', customKmPerDay, previousMeridienAccess,
    } = request;
    if (!Array.isArray(waypoints)) return failure('INVALID_REQUEST');

    const requestedStops = [origin, ...waypoints, destination];
    if (requestedStops.some(node => !adjacency.has(node))) return failure('UNKNOWN_LOCATION');

    if (typeof mode !== 'string') return failure('INVALID_TRAVEL_RATE');
    const speed = mode === 'custom' ? customKmPerDay
        : Object.hasOwn(landRatesKmPerDay, mode) ? landRatesKmPerDay[mode] : undefined;
    if (!Number.isFinite(speed) || speed <= 0) {
        return failure('INVALID_TRAVEL_RATE');
    }
    if (previousMeridienAccess !== undefined && !meridienAccesses.includes(previousMeridienAccess)) {
        return failure('INVALID_MERIDIEN_ACCESS');
    }

    const stops = requestedStops.filter((node, index) => node !== requestedStops[index - 1]);
    for (let index = 1; index < stops.length - 1; index += 1) {
        if (stops[index] !== MERIDIEN) continue;
        const before = stops[index - 1];
        const after = stops[index + 1];
        if (!meridienAccesses.includes(after) || (meridienAccesses.includes(before) && before !== after)) {
            return failure('MERIDIEN_RETURN_REQUIRED');
        }
    }
    if (origin === MERIDIEN && stops.length > 1 && previousMeridienAccess === undefined) {
        return {
            ...failure('MERIDIEN_ACCESS_REQUIRED'),
            alternatives: meridienAccesses.map(access => ({
                previousMeridienAccess: access,
                result: simulate(stops, speed, access),
            })),
        };
    }
    return simulate(stops, speed, previousMeridienAccess);
}
