import AsyncStorage from '@react-native-async-storage/async-storage';
import { ARRIVAL_THRESHOLD_METERS, distanceInMeters } from './geo';
import { LatLng } from './polyline';
import { progressOnPath } from './routeProgress';
import { routeKeyFor } from './routeRefresh';
import { stopsToVisit } from './visitedStops';

interface Point {
    lat: number;
    lng: number;
}

// The last real route this phone fetched. Every location update - including those sent
// from the background task, where no screen is mounted - is placed on its line to work
// out the road distance and time left, without a Routes call per update.
export interface EtaAnchor {
    journeyId: string;
    durationSeconds: number;
    distanceMeters: number;
    path: LatLng[];
    destination: Point;
    // The journey's stops and which route (stops plus destination) this one is for.
    stops?: Point[];
    routeKey?: string;
    // How far along the line the last position was.
    alongMeters?: number;
}

export interface RouteProgress {
    etaSeconds: number;
    remainingMeters: number;
    alongMeters: number;
}

/** Road distance and time left from a position, or null when it's off the route. */
export const estimateProgress = (anchor: EtaAnchor, pos: Point): RouteProgress | null => {
    // Anchors saved by an older version of the app have no line to follow.
    if (!anchor.path) return null;
    if (distanceInMeters(pos.lat, pos.lng, anchor.destination.lat, anchor.destination.lng) <= ARRIVAL_THRESHOLD_METERS) {
        return { etaSeconds: 0, remainingMeters: 0, alongMeters: anchor.alongMeters ?? 0 };
    }

    const progress = progressOnPath(anchor.path, pos, anchor.alongMeters);
    if (!progress || progress.totalMeters === 0) return null;

    const left = 1 - progress.alongMeters / progress.totalMeters;
    return {
        etaSeconds: Math.round(anchor.durationSeconds * left),
        remainingMeters: Math.round(anchor.distanceMeters * left),
        alongMeters: progress.alongMeters,
    };
};

export const buildEtaAnchor = (
    journeyId: string,
    route: { durationSeconds: number; distanceMeters: number; coordinates: LatLng[] },
    destination: Point,
    stops: Point[] = []
): EtaAnchor => ({
    journeyId,
    durationSeconds: route.durationSeconds,
    distanceMeters: route.distanceMeters,
    path: route.coordinates,
    destination,
    stops,
    routeKey: routeKeyFor(stops, destination),
});

const ANCHOR_KEY = 'destiny-eta-anchor';
let memoryAnchor: EtaAnchor | null | undefined;

export const setEtaAnchor = async (anchor: EtaAnchor | null): Promise<void> => {
    memoryAnchor = anchor;
    // Kept on disk too: the background location task can be started fresh by the OS
    // with no memory of the screen, and still needs this to attach an ETA.
    if (anchor) await AsyncStorage.setItem(ANCHOR_KEY, JSON.stringify(anchor));
    else await AsyncStorage.removeItem(ANCHOR_KEY);
};

const getEtaAnchor = async (): Promise<EtaAnchor | null> => {
    if (memoryAnchor !== undefined) return memoryAnchor;
    try {
        const raw = await AsyncStorage.getItem(ANCHOR_KEY);
        memoryAnchor = raw ? (JSON.parse(raw) as EtaAnchor) : null;
    } catch {
        memoryAnchor = null;
    }
    return memoryAnchor;
};

/** Progress for a position on this journey, or null when there's no route to measure on. */
export const currentProgress = async (
    journeyId: string,
    pos: Point
): Promise<(RouteProgress & { routeKey?: string }) | null> => {
    const anchor = await getEtaAnchor();
    if (!anchor || anchor.journeyId !== journeyId) return null;
    // Every position passes through here, so this is where reached stops get noticed.
    await stopsToVisit(journeyId, anchor.stops ?? [], pos);
    const progress = estimateProgress(anchor, pos);
    if (!progress) return null;
    anchor.alongMeters = progress.alongMeters;
    return { ...progress, routeKey: anchor.routeKey };
};
