import AsyncStorage from '@react-native-async-storage/async-storage';
import { distanceInMeters } from './geo';
import { STOP_REACHED_METERS } from './routeRefresh';

interface Point {
    lat: number;
    lng: number;
}

// Remembered for the journey, and on disk, so that a stop someone has driven past
// isn't routed back to - including after the app restarts.
const STORE_KEY = 'destiny-visited-stops';

interface Visited {
    journeyId: string;
    stops: string[];
}

let memory: Visited | null = null;

const keyFor = (p: Point) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

const load = async (journeyId: string): Promise<Visited> => {
    if (memory?.journeyId !== journeyId) {
        let stored: Visited | null = null;
        try {
            const raw = await AsyncStorage.getItem(STORE_KEY);
            stored = raw ? (JSON.parse(raw) as Visited) : null;
        } catch {
            // Unreadable: start again.
        }
        // Another call may have loaded it while this one waited.
        if (memory?.journeyId !== journeyId) {
            memory = stored?.journeyId === journeyId ? stored : { journeyId, stops: [] };
        }
    }
    return memory;
};

/** Notes any stop reached at `pos`, and returns the stops still to be visited. */
export const stopsToVisit = async <T extends Point>(journeyId: string, stops: T[], pos: Point): Promise<T[]> => {
    const visited = await load(journeyId);
    const reached = stops
        .filter((s) => distanceInMeters(pos.lat, pos.lng, s.lat, s.lng) <= STOP_REACHED_METERS)
        .map(keyFor)
        .filter((key) => !visited.stops.includes(key));
    if (reached.length > 0) {
        visited.stops.push(...reached);
        await AsyncStorage.setItem(STORE_KEY, JSON.stringify(visited)).catch(() => { });
    }
    return stops.filter((s) => !visited.stops.includes(keyFor(s)));
};
