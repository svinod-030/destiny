import { regionAround, MIN_SPAN_DEGREES } from '../mapRegion';

const destination = { lat: 17.39, lng: 78.36 };

describe('regionAround', () => {
    test('zooms in close on a destination by itself', () => {
        expect(regionAround(destination, [destination])).toEqual({
            latitude: 17.39,
            longitude: 78.36,
            latitudeDelta: MIN_SPAN_DEGREES,
            longitudeDelta: MIN_SPAN_DEGREES,
        });
    });

    test('stays centred on the destination and reaches the farthest stop', () => {
        const region = regionAround(destination, [destination, { lat: 17.43, lng: 78.35 }, { lat: 17.38, lng: 78.46 }]);

        expect(region.latitude).toBe(17.39);
        expect(region.latitudeDelta / 2).toBeGreaterThan(0.04);
        expect(region.longitudeDelta / 2).toBeGreaterThan(0.1);
    });
});
