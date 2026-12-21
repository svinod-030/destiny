import { progressOnPath } from '../routeProgress';

// North along a road to a stop, then back down the same road.
const outAndBack = [
    { latitude: 17.0, longitude: 78.0 },
    { latitude: 17.05, longitude: 78.0 },
    { latitude: 17.1, longitude: 78.0 },
    { latitude: 17.05, longitude: 78.0 },
    { latitude: 17.0, longitude: 78.0 },
];
const pos = { lat: 17.02, lng: 78.0 };

describe('progressOnPath', () => {
    it('takes the way out before the person has got further', () => {
        const progress = progressOnPath(outAndBack, pos)!;
        expect(progress.alongMeters / progress.totalMeters).toBeCloseTo(0.1, 2);
    });

    it('takes the way back once they have been further along', () => {
        const progress = progressOnPath(outAndBack, pos, 14_000)!;
        expect(progress.alongMeters / progress.totalMeters).toBeCloseTo(0.9, 2);
    });

    it('tolerates a little GPS drift but not another road', () => {
        expect(progressOnPath(outAndBack, { lat: 17.02, lng: 78.001 })).not.toBeNull();
        expect(progressOnPath(outAndBack, { lat: 17.02, lng: 78.01 })).toBeNull();
    });

    it('has nothing to measure on an empty line', () => {
        expect(progressOnPath([], pos)).toBeNull();
    });
});
