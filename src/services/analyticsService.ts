import { getAnalytics, logEvent, setAnalyticsCollectionEnabled } from '@react-native-firebase/analytics';

export type JoinMethod = 'code' | 'qr_camera' | 'qr_gallery';
export type JoinFailureReason = 'not_found' | 'error';
export type HistorySource = 'list' | 'detail';
export type LocationSource = 'foreground' | 'background';
// 'system': the OS reported an error. 'send': the position couldn't be saved.
export type LocationFailureStage = 'system' | 'send';

// Analytics must never break the feature it's measuring, so failures are only logged.
const safely = (action: () => unknown) => {
    const report = (error: unknown) => console.warn('Analytics call failed:', error);
    try {
        Promise.resolve(action()).catch(report);
    } catch (error) {
        report(error);
    }
};

// Parameters are limited to counts and fixed labels on purpose: no names, no
// locations and no journey codes (a code is enough to read that journey).
const log = (name: string, params?: Record<string, string | number>) =>
    safely(() => logEvent(getAnalytics(), name, params));

export const analyticsService = {
    /**
     * Development builds don't report, so testing doesn't skew the numbers. Set
     * EXPO_PUBLIC_ANALYTICS_DEBUG=true to check events in Firebase DebugView.
     */
    init: () =>
        safely(() =>
            setAnalyticsCollectionEnabled(
                getAnalytics(),
                !__DEV__ || process.env.EXPO_PUBLIC_ANALYTICS_DEBUG === 'true'
            )
        ),

    onboardingFinished: () => log('tutorial_complete'),
    nameSaved: () => log('name_saved'),
    journeyCreated: (stopsCount: number) => log('journey_created', { stops_count: stopsCount }),
    inviteOpened: () => log('invite_opened'),
    inviteShared: () => log('invite_shared'),
    journeyJoined: (method: JoinMethod) => log('journey_joined', { method }),
    joinFailed: (reason: JoinFailureReason) => log('join_failed', { reason }),
    journeyEnded: (memberCount: number) => log('journey_ended', { member_count: memberCount }),
    journeyLeft: () => log('journey_left'),
    historyViewed: (journeysCount: number) => log('history_viewed', { journeys_count: journeysCount }),
    historyDetailViewed: () => log('history_detail_viewed'),
    historyRepeatClicked: (source: HistorySource) => log('history_repeat_clicked', { source }),
    // Tapping Delete only opens a confirmation, so the tap and the deletion are counted apart.
    historyDeleteClicked: (source: HistorySource) => log('history_delete_clicked', { source }),
    historyDeleted: (source: HistorySource) => log('history_deleted', { source }),
    locationStartFailed: (reason: string) => log('location_start_failed', { reason }),
    locationUpdateFailed: (stage: LocationFailureStage, source: LocationSource, reason: string) =>
        log('location_update_failed', { stage, source, reason }),
    backgroundLocationSession: (params: Record<string, number>) => log('location_background_session', params),
};
