import * as Location from 'expo-location';
import { beginSharing, startBackgroundUpdates } from '../locationSharing';
import { ensureNotificationPermission, showJourneyNotification } from '../journeyNotification';

jest.mock('expo-location', () => ({
    Accuracy: { High: 4 },
    startLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
    stopLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
    hasStartedLocationUpdatesAsync: jest.fn(() => Promise.resolve(true)),
}));
jest.mock('../../tasks/locationTask', () => ({
    BACKGROUND_LOCATION_TASK: 'task',
    setBackgroundLocationTarget: jest.fn(() => Promise.resolve()),
    clearBackgroundLocationTarget: jest.fn(() => Promise.resolve()),
}));
jest.mock('../journeyNotification', () => ({
    ensureNotificationPermission: jest.fn(() => Promise.resolve(true)),
    showJourneyNotification: jest.fn(() => Promise.resolve()),
    dismissJourneyNotification: jest.fn(() => Promise.resolve()),
}));

const start = (session: ReturnType<typeof beginSharing>) => startBackgroundUpdates(session, 'J1', 'm1', null);

describe('startBackgroundUpdates', () => {
    beforeEach(() => jest.clearAllMocks());

    test('starts sharing while the journey is open', async () => {
        const session = beginSharing();
        await start(session);

        expect(Location.startLocationUpdatesAsync).toHaveBeenCalledTimes(1);
        expect(Location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
        session.end();
    });

    test('does not start if the journey is left while asking permission', async () => {
        const session = beginSharing();
        (ensureNotificationPermission as jest.Mock).mockImplementationOnce(async () => {
            session.end();
            return true;
        });
        await start(session);

        expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled();
        expect(showJourneyNotification).not.toHaveBeenCalled();
    });

    test('stops again if the journey is left while starting', async () => {
        const session = beginSharing();
        (Location.startLocationUpdatesAsync as jest.Mock).mockImplementationOnce(async () => session.end());
        await start(session);

        expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledTimes(1);
    });

    test('leaves the task running for a newer session', async () => {
        const session = beginSharing();
        let newer: ReturnType<typeof beginSharing> | undefined;
        (Location.startLocationUpdatesAsync as jest.Mock).mockImplementationOnce(async () => {
            session.end();
            newer = beginSharing();
        });
        await start(session);

        expect(Location.stopLocationUpdatesAsync).not.toHaveBeenCalled();
        newer?.end();
    });
});
