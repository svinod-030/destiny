import { buildEtaAnchor, currentProgress, estimateProgress, setEtaAnchor } from '../etaAnchor';
import { routeKeyFor } from '../routeRefresh';
import { stopsToVisit } from '../visitedStops';

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
}));

// Due north then due east: the road is much longer than the straight line.
const path = [
    { latitude: 17.2, longitude: 78.2 },
    { latitude: 17.3, longitude: 78.2 },
    { latitude: 17.3, longitude: 78.3 },
];
const dest = { lat: 17.3, lng: 78.3 };
const anchor = buildEtaAnchor('J1', { durationSeconds: 1800, distanceMeters: 22_000, coordinates: path }, dest);

describe('estimateProgress', () => {
    it('is the whole route at the start', () => {
        expect(estimateProgress(anchor, { lat: 17.2, lng: 78.2 })).toMatchObject({
            etaSeconds: 1800,
            remainingMeters: 22_000,
        });
    });

    it('shrinks by the road covered', () => {
        const corner = estimateProgress(anchor, { lat: 17.3, lng: 78.2 })!;
        // 11.05 km of the 21.68 km line is done.
        expect(corner.remainingMeters).toBeGreaterThan(10_500);
        expect(corner.remainingMeters).toBeLessThan(11_100);
        expect(corner.etaSeconds).toBeLessThan(900);
    });

    it('is 0 at the destination', () => {
        expect(estimateProgress(anchor, { lat: 17.3001, lng: 78.3 })).toMatchObject({
            etaSeconds: 0,
            remainingMeters: 0,
        });
    });

    it('gives up (null) off the route', () => {
        expect(estimateProgress(anchor, { lat: 17.25, lng: 78.25 })).toBeNull();
    });

    it('ignores anchors saved without a route line', () => {
        expect(estimateProgress({ ...anchor, path: undefined as never }, { lat: 17.2, lng: 78.2 })).toBeNull();
    });
});

describe('currentProgress', () => {
    const stop = { lat: 17.3, lng: 78.2 };

    it('says which route it measured on, and notes stops passed on the way', async () => {
        await setEtaAnchor(
            buildEtaAnchor('J2', { durationSeconds: 1800, distanceMeters: 22_000, coordinates: path }, dest, [stop])
        );

        expect(await currentProgress('J2', stop)).toMatchObject({ routeKey: routeKeyFor([stop], dest) });
        // Well past the stop now: it stays visited.
        expect(await stopsToVisit('J2', [stop], { lat: 17.3, lng: 78.25 })).toEqual([]);
    });
});
