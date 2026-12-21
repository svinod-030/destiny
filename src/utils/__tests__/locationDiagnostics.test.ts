import * as Location from 'expo-location';
import { analyticsService } from '../../services/analyticsService';
import {
    beginBackgroundSession,
    clearLocationDiagnostics,
    endBackgroundSession,
    failureReason,
    recordLocationSent,
    reportLocationFailure,
} from '../locationDiagnostics';

jest.mock('@react-native-async-storage/async-storage', () => {
    const store = new Map<string, string>();
    return {
        getItem: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
        setItem: jest.fn((key: string, value: string) => Promise.resolve(void store.set(key, value))),
        removeItem: jest.fn((key: string) => Promise.resolve(void store.delete(key))),
    };
});
jest.mock('expo-location', () => ({ getLastKnownPositionAsync: jest.fn() }));
jest.mock('../../services/analyticsService', () => ({
    analyticsService: { backgroundLocationSession: jest.fn(), locationUpdateFailed: jest.fn() },
}));

const at = (latitude: number) =>
    (Location.getLastKnownPositionAsync as jest.Mock).mockResolvedValue({ coords: { latitude, longitude: 78.36 } });
const session = analyticsService.backgroundLocationSession as jest.Mock;

describe('background sessions', () => {
    let now = 1_000_000;
    beforeEach(async () => {
        jest.clearAllMocks();
        jest.spyOn(Date, 'now').mockImplementation(() => now);
        await clearLocationDiagnostics();
        at(17.39);
    });

    test('flags a stall when nothing was sent while moving', async () => {
        await beginBackgroundSession();
        now += 120_000;
        at(17.40);
        await endBackgroundSession(false);

        expect(session).toHaveBeenCalledWith(
            expect.objectContaining({ seconds: 120, updates_sent: 0, stalled: 1, app_restarted: 0 })
        );
        expect(session.mock.calls[0][0].behind_meters).toBeGreaterThan(1000);
    });

    test('counts updates sent and their worst delay', async () => {
        await beginBackgroundSession();
        now += 60_000;
        await recordLocationSent({ lat: 17.40, lng: 78.36 }, now - 45_000);
        await recordLocationSent({ lat: 17.40, lng: 78.36 }, now - 2_000);
        at(17.40);
        await endBackgroundSession(true);

        expect(session).toHaveBeenCalledWith({
            seconds: 60,
            updates_sent: 2,
            max_delay_seconds: 45,
            behind_meters: 0,
            stalled: 0,
            app_restarted: 1,
        });
    });

    test('ignores short spells and reports each one once', async () => {
        await beginBackgroundSession();
        now += 10_000;
        await endBackgroundSession(false);
        await endBackgroundSession(false);

        expect(session).not.toHaveBeenCalled();
    });

    test('reports nothing after sharing stops', async () => {
        await beginBackgroundSession();
        await clearLocationDiagnostics();
        now += 120_000;
        await endBackgroundSession(true);

        expect(session).not.toHaveBeenCalled();
    });
});

describe('failures', () => {
    test('sends the error code, never the message', () => {
        expect(failureReason({ code: 'permission-denied', message: 'journeys/ABC123' })).toBe('permission-denied');
        expect(failureReason(new TypeError('journeys/ABC123'))).toBe('TypeError');
    });

    test('reports a repeating failure once, and not a finished journey', () => {
        jest.clearAllMocks();
        reportLocationFailure('send', 'background', { code: 'unavailable' });
        reportLocationFailure('send', 'background', { code: 'unavailable' });
        reportLocationFailure('send', 'background', { code: 'not-found' });

        expect(analyticsService.locationUpdateFailed).toHaveBeenCalledTimes(1);
    });
});
