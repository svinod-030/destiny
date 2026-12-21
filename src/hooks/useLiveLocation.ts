import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { journeyService } from '../services/journeyService';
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
} from '../utils/journeyNotification';
import { distanceInMeters, hasArrived } from '../utils/geo';
import { currentProgress, setEtaAnchor } from '../utils/etaAnchor';
import { analyticsService } from '../services/analyticsService';
import {
    beginBackgroundSession,
    clearLocationDiagnostics,
    endBackgroundSession,
    failureReason,
    reportLocationFailure,
} from '../utils/locationDiagnostics';

type Coordinate = { lat: number; lng: number };

interface UseLiveLocationOptions {
    journeyId: string | null;
    memberId: string | null;
    enabled: boolean;
    destination: Coordinate | null;
}

const WATCH_OPTIONS: Location.LocationOptions = {
    // GPS-grade: the coarser setting can be ~100 m out, which shows up in the distances.
    accuracy: Location.Accuracy.High,
    timeInterval: 8000,
    distanceInterval: 15,
};

const startBackgroundUpdates = async (journeyId: string, memberId: string, destination: Coordinate | null) => {
    await setBackgroundLocationTarget(journeyId, memberId, destination);

    // Started every time, even if the task is already registered: a registration
    // outlives the app being killed, but the service doing the work doesn't. Starting
    // again is safe - it restarts the updates and brings the service back if needed.
    // Permission comes first, or Android 13+ keeps the service's notification hidden.
    await ensureNotificationPermission();
    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
        ...WATCH_OPTIONS,
        foregroundService: {
            notificationTitle: JOURNEY_NOTIFICATION_TITLE,
            notificationBody: JOURNEY_NOTIFICATION_BODY,
        },
    });
    await showJourneyNotification();
};

// Foreground-only by default (updates pause while the app is backgrounded, so no
// "Always Allow" prompt is needed just to use the app). If the user opts into
// background access when prompted at journey start, we switch to a background
// location task instead, which keeps updating even while the app isn't in view.
export const useLiveLocation = ({ journeyId, memberId, enabled, destination }: UseLiveLocationOptions) => {
    const [permissionDenied, setPermissionDenied] = useState(false);
    const [isBackgroundEnabled, setIsBackgroundEnabled] = useState(false);
    const [showBackgroundPrompt, setShowBackgroundPrompt] = useState(false);
    const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
    const sharesInBackgroundRef = useRef(false);

    // The journey's destination is known asynchronously (after the Firestore doc
    // loads), slightly after tracking starts - a ref lets the location callbacks
    // always read the latest value without restarting the watcher/task.
    const destinationRef = useRef(destination);
    useEffect(() => {
        destinationRef.current = destination;
        if (journeyId && memberId) {
            Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).then((started) => {
                if (started) setBackgroundLocationTarget(journeyId, memberId, destination).catch(() => { });
            });
        }
    }, [destination, journeyId, memberId]);

    useEffect(() => {
        if (!enabled || !journeyId || !memberId) return;

        let isMounted = true;

        const pushLocation = (location: Location.LocationObject) => {
            const dest = destinationRef.current;
            const arrived = dest
                ? hasArrived(
                      distanceInMeters(location.coords.latitude, location.coords.longitude, dest.lat, dest.lng)
                  )
                : false;

            return currentProgress(journeyId, {
                lat: location.coords.latitude,
                lng: location.coords.longitude,
            }).then((progress) =>
                journeyService.updateMemberLocation(
                    journeyId,
                    memberId,
                    location.coords.latitude,
                    location.coords.longitude,
                    location.coords.heading,
                    arrived,
                    progress?.etaSeconds,
                    progress?.remainingMeters
                )
            );
        };

        const startForegroundWatch = async () => {
            subscriptionRef.current = await Location.watchPositionAsync(WATCH_OPTIONS, (location) => {
                pushLocation(location).catch((error) => {
                    console.error('Failed to push location:', error);
                    reportLocationFailure('send', 'foreground', error);
                });
            });
        };

        const start = async () => {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                if (isMounted) setPermissionDenied(true);
                return;
            }
            if (isMounted) setPermissionDenied(false);

            // A spell still open here means the app was killed while in the background.
            await endBackgroundSession(true);

            const { status: backgroundStatus } = await Location.getBackgroundPermissionsAsync();
            if (backgroundStatus === 'granted') {
                if (isMounted) setIsBackgroundEnabled(true);
                sharesInBackgroundRef.current = true;
                await startBackgroundUpdates(journeyId, memberId, destinationRef.current);
            } else {
                if (isMounted) setShowBackgroundPrompt(true);
                await startForegroundWatch();
            }
        };

        // Only measured with background access: without it, pausing is expected.
        const appState = AppState.addEventListener('change', (state) => {
            if (!sharesInBackgroundRef.current) return;
            if (state === 'background') beginBackgroundSession();
            else if (state === 'active') endBackgroundSession(false);
        });

        start().catch((error) => {
            console.error('Failed to start location sharing:', error);
            analyticsService.locationStartFailed(failureReason(error));
        });

        return () => {
            isMounted = false;
            appState.remove();
            sharesInBackgroundRef.current = false;
            clearLocationDiagnostics();
            subscriptionRef.current?.remove();
            subscriptionRef.current = null;
            clearBackgroundLocationTarget().catch(() => { });
            setEtaAnchor(null).catch(() => { });
            dismissJourneyNotification();
            Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
                .then((started) => {
                    if (started) return Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
                })
                .catch(() => { });
        };
    }, [enabled, journeyId, memberId]);

    const enableBackgroundTracking = async (): Promise<boolean> => {
        setShowBackgroundPrompt(false);
        const { status } = await Location.requestBackgroundPermissionsAsync();
        if (status !== 'granted' || !journeyId || !memberId) return false;

        subscriptionRef.current?.remove();
        subscriptionRef.current = null;
        try {
            await startBackgroundUpdates(journeyId, memberId, destinationRef.current);
        } catch (error) {
            analyticsService.locationStartFailed(failureReason(error));
            throw error;
        }
        sharesInBackgroundRef.current = true;
        setIsBackgroundEnabled(true);
        return true;
    };

    const dismissBackgroundPrompt = () => setShowBackgroundPrompt(false);

    return { permissionDenied, isBackgroundEnabled, showBackgroundPrompt, enableBackgroundTracking, dismissBackgroundPrompt };
};
