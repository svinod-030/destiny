import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LocationObject } from 'expo-location';
import { journeyService } from '../services/journeyService';
import { distanceInMeters, hasArrived } from '../utils/geo';
import { currentProgress } from '../utils/etaAnchor';
import { recordLocationSent, reportLocationFailure } from '../utils/locationDiagnostics';

export const BACKGROUND_LOCATION_TASK = 'destiny-background-location';

const TARGET_KEY = 'destiny-background-location-target';

interface BackgroundLocationTarget {
    journeyId: string;
    memberId: string;
    destination?: { lat: number; lng: number } | null;
}

export const setBackgroundLocationTarget = (
    journeyId: string,
    memberId: string,
    destination?: { lat: number; lng: number } | null
) => AsyncStorage.setItem(TARGET_KEY, JSON.stringify({ journeyId, memberId, destination } satisfies BackgroundLocationTarget));

export const clearBackgroundLocationTarget = () => AsyncStorage.removeItem(TARGET_KEY);

// Defined at module scope so it registers on app startup, including a headless relaunch
// after the OS kills the app while a background location task is still active.
TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error) {
        console.error('Background location task error:', error);
        reportLocationFailure('system', 'background', error);
        return;
    }

    // Updates held back by the OS arrive together, oldest first; only the newest is current.
    const location = (data as { locations?: LocationObject[] } | undefined)?.locations?.reduce<LocationObject | undefined>(
        (newest, next) => (!newest || next.timestamp >= newest.timestamp ? next : newest),
        undefined
    );
    if (!location) return;

    try {
        const raw = await AsyncStorage.getItem(TARGET_KEY);
        if (!raw) return;

        const { journeyId, memberId, destination }: BackgroundLocationTarget = JSON.parse(raw);
        if (!journeyId || !memberId) return;

        const arrived = destination
            ? hasArrived(
                  distanceInMeters(location.coords.latitude, location.coords.longitude, destination.lat, destination.lng)
              )
            : false;

        const progress = await currentProgress(journeyId, {
            lat: location.coords.latitude,
            lng: location.coords.longitude,
        });
        await journeyService.updateMemberLocation(
            journeyId,
            memberId,
            location.coords.latitude,
            location.coords.longitude,
            location.coords.heading,
            arrived,
            progress?.etaSeconds,
            progress?.remainingMeters,
            progress?.routeKey
        );
        await recordLocationSent({ lat: location.coords.latitude, lng: location.coords.longitude }, location.timestamp);
    } catch (e) {
        console.error('Failed to push background location:', e);
        reportLocationFailure('send', 'background', e);
    }
});
