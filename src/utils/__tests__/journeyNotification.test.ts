import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { showJourneyNotification } from '../journeyNotification';

jest.mock('expo-notifications', () => ({
    AndroidImportance: { LOW: 2, DEFAULT: 3, HIGH: 4 },
    getPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
    requestPermissionsAsync: jest.fn(),
    setNotificationChannelAsync: jest.fn(() => Promise.resolve()),
    scheduleNotificationAsync: jest.fn(() => Promise.resolve()),
}));

describe('showJourneyNotification', () => {
    const originalOS = Platform.OS;
    afterEach(() => {
        Platform.OS = originalOS;
        jest.clearAllMocks();
    });

    test('adds nothing on Android, where the location service already shows one', async () => {
        Platform.OS = 'android';
        await showJourneyNotification();
        expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    });

    test('shows one on iOS', async () => {
        Platform.OS = 'ios';
        await showJourneyNotification();
        expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    });
});
