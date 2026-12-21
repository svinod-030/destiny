import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Journey } from '../types/journey';
import { useFeatureFlagsStore } from '../store/useFeatureFlagsStore';
import { directionsService, JourneyRoute } from '../services/directionsService';
import { hasArrived, distanceInMeters } from '../utils/geo';
import { LastFetch, shouldRefreshRoute, viewerRouteKey } from '../utils/routeRefresh';
import { stopsToVisit } from '../utils/visitedStops';
import { buildEtaAnchor, currentProgress, setEtaAnchor } from '../utils/etaAnchor';
import { progressOnPath } from '../utils/routeProgress';
import { journeyService } from '../services/journeyService';

/**
 * Driving route from the viewer's own position, through the journey's stops (in
 * order), to the destination. Personal to each device - everyone is somewhere
 * different. Quietly yields no route if the position isn't known yet, the person has
 * arrived, or the Directions call fails (the map just keeps working without the line).
 */
export const useJourneyRoute = (journey: Journey | null, uid: string | null) => {
    // Remote kill-switch (config/features.directionsEnabled): when off, no Directions
    // calls are made and any route already on screen is dropped.
    const enabled = useFeatureFlagsStore((state) => state.directionsEnabled);
    const [route, setRoute] = useState<JourneyRoute | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    // The journey screen can stay mounted while the app is backgrounded (tracking keeps
    // running), but nobody is looking at the route then - don't pay for refreshes.
    const [appActive, setAppActive] = useState(AppState.currentState === 'active');
    useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
        return () => sub.remove();
    }, []);
    const lastFetchRef = useRef<LastFetch | null>(null);
    const inFlightRef = useRef(false);

    const me = journey && uid ? journey.members[uid] : undefined;
    const myLat = me?.lat ?? null;
    const myLng = me?.lng ?? null;

    useEffect(() => {
        if (!enabled) {
            lastFetchRef.current = null;
            setRoute(null);
            setEtaAnchor(null).catch(() => { });
            return;
        }
        if (!appActive || !journey || myLat == null || myLng == null) return;

        const origin = { lat: myLat, lng: myLng };
        const destination = journey.destination;

        if (hasArrived(distanceInMeters(myLat, myLng, destination.lat, destination.lng))) {
            lastFetchRef.current = null;
            setRoute(null);
            setEtaAnchor(null).catch(() => { });
            return;
        }

        // Stops already reached are left out, so the route doesn't turn back to them.
        let superseded = false;
        stopsToVisit(journey.id, journey.stops ?? [], origin).then((stops) => {
            if (superseded) return;
            const routeKey = viewerRouteKey(journey.stops ?? [], stops, destination);
            const offRoute = !!route && !progressOnPath(route.coordinates, origin);
            if (inFlightRef.current || !shouldRefreshRoute(lastFetchRef.current, origin, routeKey, Date.now(), offRoute)) return;

            inFlightRef.current = true;
            setIsLoading(true);
            directionsService
                .getRoute(origin, stops, destination)
                .then((result) => {
                    lastFetchRef.current = { origin, routeKey, at: Date.now(), failed: false };
                    setRoute(result);
                    // Everyone's phone writes its own distance and time left, measured on this
                    // line. Share them now rather than waiting for the next movement.
                    setEtaAnchor(buildEtaAnchor(journey.id, result, destination, journey.stops ?? []))
                        .then(async () => {
                            const progress = await currentProgress(journey.id, origin);
                            if (progress && uid) {
                                await journeyService.updateMemberProgress(
                                    journey.id,
                                    uid,
                                    progress.etaSeconds,
                                    progress.remainingMeters,
                                    progress.routeKey
                                );
                            }
                        })
                        .catch((error) => console.warn('Could not share route progress:', error?.message ?? error));
                })
                .catch((error) => {
                    // No line is a fine fallback; log once per attempt and back off (see routeRefresh).
                    console.warn('Could not load directions:', error?.message ?? error);
                    lastFetchRef.current = { origin, routeKey, at: Date.now(), failed: true };
                })
                .finally(() => {
                    inFlightRef.current = false;
                    setIsLoading(false);
                });
        });
        return () => {
            superseded = true;
        };
        // Re-runs on every position / stop change; shouldRefreshRoute decides if it's worth a call.
    }, [enabled, appActive, journey?.id, journey?.stops, journey?.destination, myLat, myLng]);

    return { route: enabled ? route : null, isLoading };
};
