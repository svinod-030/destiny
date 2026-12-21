import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { journeyService } from '../services/journeyService';
import { BACKGROUND_LOCATION_TASK, setBackgroundLocationTarget } from '../tasks/locationTask';
import {
    beginSharing,
    SharingSession,
    startBackgroundUpdates,
    stopBackgroundUpdates,
    WATCH_OPTIONS,
} from '../utils/locationSharing';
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
    const sessionRef = useRef<SharingSession | null>(null);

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

        const session = beginSharing();
        sessionRef.current = session;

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
                    progress?.remainingMeters,
                    progress?.routeKey
                )
            );
        };

        const startForegroundWatch = async () => {
            const subscription = await Location.watchPositionAsync(WATCH_OPTIONS, (location) => {
                pushLocation(location).catch((error) => {
                    console.error('Failed to push location:', error);
                    reportLocationFailure('send', 'foreground', error);
                });
            });
            if (session.isCurrent()) subscriptionRef.current = subscription;
            else subscription.remove();
        };

        const start = async () => {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (!session.isCurrent()) return;
            if (status !== 'granted') {
                setPermissionDenied(true);
                return;
            }
            setPermissionDenied(false);

            // A spell still open here means the app was killed while in the background.
            await endBackgroundSession(true);

            const { status: backgroundStatus } = await Location.getBackgroundPermissionsAsync();
            if (!session.isCurrent()) return;
            if (backgroundStatus === 'granted') {
                setIsBackgroundEnabled(true);
                sharesInBackgroundRef.current = true;
                await startBackgroundUpdates(session, journeyId, memberId, destinationRef.current);
            } else {
                setShowBackgroundPrompt(true);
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
            session.end();
            appState.remove();
            sharesInBackgroundRef.current = false;
            clearLocationDiagnostics();
            subscriptionRef.current?.remove();
            subscriptionRef.current = null;
            setEtaAnchor(null).catch(() => { });
            stopBackgroundUpdates();
        };
    }, [enabled, journeyId, memberId]);

    const enableBackgroundTracking = async (): Promise<boolean> => {
        setShowBackgroundPrompt(false);
        const { status } = await Location.requestBackgroundPermissionsAsync();
        const session = sessionRef.current;
        if (status !== 'granted' || !journeyId || !memberId || !session?.isCurrent()) return false;

        subscriptionRef.current?.remove();
        subscriptionRef.current = null;
        try {
            await startBackgroundUpdates(session, journeyId, memberId, destinationRef.current);
        } catch (error) {
            analyticsService.locationStartFailed(failureReason(error));
            throw error;
        }
        if (!session.isCurrent()) return false;
        sharesInBackgroundRef.current = true;
        setIsBackgroundEnabled(true);
        return true;
    };

    const dismissBackgroundPrompt = () => setShowBackgroundPrompt(false);

    return { permissionDenied, isBackgroundEnabled, showBackgroundPrompt, enableBackgroundTracking, dismissBackgroundPrompt };
};
