import * as Location from 'expo-location';
import {
    BACKGROUND_LOCATION_TASK,
    setBackgroundLocationTarget,
    clearBackgroundLocationTarget,
} from '../tasks/locationTask';
import {
    showJourneyNotification,
    dismissJourneyNotification,
    ensureNotificationPermission,
    JOURNEY_NOTIFICATION_TITLE,
    JOURNEY_NOTIFICATION_BODY,
} from './journeyNotification';

export const WATCH_OPTIONS: Location.LocationOptions = {
    // GPS-grade: the coarser setting can be ~100 m out, which shows up in the distances.
    accuracy: Location.Accuracy.High,
    timeInterval: 8000,
    distanceInterval: 15,
};

export interface SharingSession {
    /** False once this session has been ended or replaced. */
    isCurrent: () => boolean;
    end: () => void;
}

// Starting takes several steps, some waiting on the person, and they may leave the
// journey in the meantime. A session lets each step check it is still wanted.
let started = 0;
let current: number | null = null;

export const beginSharing = (): SharingSession => {
    const mine = ++started;
    current = mine;
    return {
        isCurrent: () => current === mine,
        end: () => {
            if (current === mine) current = null;
        },
    };
};

export const stopBackgroundUpdates = async () => {
    // Not awaited, so that the check below isn't delayed into a newer session's start.
    clearBackgroundLocationTarget().catch(() => { });
    dismissJourneyNotification();
    try {
        if (await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)) {
            await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
        }
    } catch {
        // Nothing to stop.
    }
};

export const startBackgroundUpdates = async (
    session: SharingSession,
    journeyId: string,
    memberId: string,
    destination: { lat: number; lng: number } | null
) => {
    if (!session.isCurrent()) return;
    await setBackgroundLocationTarget(journeyId, memberId, destination);

    // Started every time, even if the task is already registered: a registration
    // outlives the app being killed, but the service doing the work doesn't. Starting
    // again is safe - it restarts the updates and brings the service back if needed.
    // Permission comes first, or Android 13+ keeps the service's notification hidden.
    await ensureNotificationPermission();
    if (session.isCurrent()) {
        await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
            ...WATCH_OPTIONS,
            foregroundService: {
                notificationTitle: JOURNEY_NOTIFICATION_TITLE,
                notificationBody: JOURNEY_NOTIFICATION_BODY,
            },
        });
    }
    if (session.isCurrent()) await showJourneyNotification();

    // Ended while starting: undo, unless a newer session is now using the task.
    if (!session.isCurrent() && current === null) await stopBackgroundUpdates();
};
