import { cleanJourney } from '../cleanJourney';
import { routeKeyFor } from '../routeRefresh';
import { Journey, JourneyMember } from '../../types/journey';

const destination = { name: 'Lake', lat: 17.3, lng: 78.3 };
const current = routeKeyFor([], destination);

const member = (over: Partial<JourneyMember>): JourneyMember => ({
    id: 'm1',
    name: 'Sam',
    color: '#000',
    isCreator: false,
    lat: 17.2,
    lng: 78.2,
    heading: null,
    hasArrived: false,
    arrivedAt: null,
    updatedAt: null,
    remainingMeters: 5000,
    etaSeconds: 600,
    routeKey: current,
    ...over,
});

const clean = (members: Record<string, unknown>) =>
    cleanJourney({ destination, stops: [], members } as unknown as Journey).members;

describe('cleanJourney', () => {
    test('drops an entry re-created after its owner left', () => {
        expect(Object.keys(clean({ m1: member({}), gone: { etaSeconds: 1, remainingMeters: 2 } }))).toEqual(['m1']);
    });

    test('keeps figures measured on the current route', () => {
        expect(clean({ m1: member({}) }).m1).toMatchObject({ remainingMeters: 5000, etaSeconds: 600 });
    });

    test('ignores figures measured before the route was edited', () => {
        const old = routeKeyFor([], { lat: 17.9, lng: 78.9 });

        expect(clean({ m1: member({ routeKey: old }) }).m1).toMatchObject({ remainingMeters: null, etaSeconds: null });
    });

    test('keeps zero for someone standing at the destination', () => {
        const arrived = member({ lat: 17.3, lng: 78.3, remainingMeters: 0, etaSeconds: 0, routeKey: null });

        expect(clean({ m1: arrived }).m1.remainingMeters).toBe(0);
    });
});
