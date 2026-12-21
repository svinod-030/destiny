import { logEvent, setAnalyticsCollectionEnabled } from '@react-native-firebase/analytics';
import { analyticsService } from '../analyticsService';

jest.mock('@react-native-firebase/analytics', () => ({
    getAnalytics: jest.fn(() => 'analytics'),
    logEvent: jest.fn(),
    setAnalyticsCollectionEnabled: jest.fn(() => Promise.resolve()),
}));

describe('analyticsService', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('logs events with only counts and fixed labels', () => {
        analyticsService.journeyCreated(2);
        analyticsService.journeyJoined('qr_camera');
        analyticsService.journeyEnded(4);

        expect((logEvent as jest.Mock).mock.calls).toEqual([
            ['analytics', 'journey_created', { stops_count: 2 }],
            ['analytics', 'journey_joined', { method: 'qr_camera' }],
            ['analytics', 'journey_ended', { member_count: 4 }],
        ]);
    });

    test('logs history actions with where they happened', () => {
        analyticsService.historyViewed(3);
        analyticsService.historyRepeatClicked('list');
        analyticsService.historyDeleteClicked('detail');
        analyticsService.historyDeleted('detail');

        expect((logEvent as jest.Mock).mock.calls).toEqual([
            ['analytics', 'history_viewed', { journeys_count: 3 }],
            ['analytics', 'history_repeat_clicked', { source: 'list' }],
            ['analytics', 'history_delete_clicked', { source: 'detail' }],
            ['analytics', 'history_deleted', { source: 'detail' }],
        ]);
    });

    test('does not throw when logging fails', () => {
        (logEvent as jest.Mock).mockImplementationOnce(() => {
            throw new Error('native module missing');
        });

        expect(() => analyticsService.inviteShared()).not.toThrow();
    });

    test('keeps collection off in development builds unless asked for', () => {
        analyticsService.init();
        expect(setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith('analytics', false);

        process.env.EXPO_PUBLIC_ANALYTICS_DEBUG = 'true';
        analyticsService.init();
        expect(setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith('analytics', true);
        delete process.env.EXPO_PUBLIC_ANALYTICS_DEBUG;
    });
});
