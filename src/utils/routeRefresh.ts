import { distanceInMeters } from './geo';

interface Point {
    lat: number;
    lng: number;
}

export interface LastFetch {
    origin: Point;
    // Identifies which stops/destination the route was built for.
    routeKey: string;
    at: number;
    failed: boolean;
}

export const MIN_REFRESH_INTERVAL_MS = 120_000;
export const RETRY_AFTER_FAILURE_MS = 5 * 60_000;
export const MOVED_FAR_METERS = 800;
// Leaving the route is worth a new one much sooner, so distances don't stay wrong.
export const OFF_ROUTE_REFRESH_INTERVAL_MS = 45_000;
export const OFF_ROUTE_MOVED_METERS = 200;
// A stop this close to where the person is has already been reached - routing "via" it
// again would send them back to it.
export const STOP_REACHED_METERS = 150;

export const routeKeyFor = (stops: Point[], destination: Point): string =>
    [...stops, destination].map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');

/**
 * The viewer's own route changes when a stop is reached, and also when the journey is
 * edited, even if only a stop already reached was touched.
 */
export const viewerRouteKey = (journeyStops: Point[], stopsToGo: Point[], destination: Point): string =>
    `${routeKeyFor(journeyStops, destination)}/${routeKeyFor(stopsToGo, destination)}`;

/**
 * The route is refetched when the stops/destination change right away, and otherwise
 * only after a minimum interval and once the person has moved a good way from where
 * the last route started - so live location updates (every few seconds) don't each
 * cost a Routes API call. Someone who has left the route gets a new one sooner. After a
 * failure it backs off for a while.
 */
export const shouldRefreshRoute = (
    last: LastFetch | null,
    origin: Point,
    routeKey: string,
    now: number,
    offRoute = false
): boolean => {
    if (!last) return true;
    if (last.routeKey !== routeKey) return true;

    const elapsed = now - last.at;
    if (last.failed) return elapsed >= RETRY_AFTER_FAILURE_MS;
    if (elapsed < (offRoute ? OFF_ROUTE_REFRESH_INTERVAL_MS : MIN_REFRESH_INTERVAL_MS)) return false;

    const moved = distanceInMeters(last.origin.lat, last.origin.lng, origin.lat, origin.lng);
    return moved >= (offRoute ? OFF_ROUTE_MOVED_METERS : MOVED_FAR_METERS);
};
