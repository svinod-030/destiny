import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { analyticsService, LocationFailureStage, LocationSource } from '../services/analyticsService';
import { distanceInMeters } from './geo';

// Tracks how well location sharing works, for analytics. A stalled background task
// can't report itself, so each spell in the background is measured from the outside
// and reported once the app is back on screen (or at its next launch, if it was killed).

const SESSION_KEY = 'destiny-location-background-session';
const LAST_SENT_KEY = 'destiny-location-last-sent';
// Shorter spells are mostly permission dialogs and quick app switches.
const MIN_SESSION_SECONDS = 30;
// Being this far from the last position sent means the group is seeing a stale one.
export const STALLED_METERS = 200;
// A failure tends to repeat every few seconds; one report per interval is enough.
const FAILURE_REPORT_INTERVAL_MS = 10 * 60 * 1000;

interface BackgroundSession {
    startedAt: number;
    updatesSent: number;
    maxDelaySeconds: number;
}

type Coordinate = { lat: number; lng: number };

// Diagnostics must never get in the way of the sharing they measure.
const quietly = async (action: () => Promise<void>) => {
    try {
        await action();
    } catch (error) {
        console.warn('Location diagnostics failed:', error);
    }
};

const read = async <T>(key: string): Promise<T | null> => {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
};

const currentPosition = async (): Promise<Coordinate | null> => {
    const position = await Location.getLastKnownPositionAsync();
    return position ? { lat: position.coords.latitude, lng: position.coords.longitude } : null;
};

export const beginBackgroundSession = () =>
    quietly(async () => {
        await AsyncStorage.setItem(
            SESSION_KEY,
            JSON.stringify({ startedAt: Date.now(), updatesSent: 0, maxDelaySeconds: 0 } satisfies BackgroundSession)
        );
        // Without a starting point, a task that never runs would look like no delay at all.
        if (!(await read(LAST_SENT_KEY))) {
            const position = await currentPosition();
            if (position) await AsyncStorage.setItem(LAST_SENT_KEY, JSON.stringify(position));
        }
    });

/** Call once a position has reached the database. */
export const recordLocationSent = (position: Coordinate, fixTimestamp: number) =>
    quietly(async () => {
        await AsyncStorage.setItem(LAST_SENT_KEY, JSON.stringify(position));
        const session = await read<BackgroundSession>(SESSION_KEY);
        if (!session) return;

        const delaySeconds = Math.round((Date.now() - fixTimestamp) / 1000);
        await AsyncStorage.setItem(
            SESSION_KEY,
            JSON.stringify({
                ...session,
                updatesSent: session.updatesSent + 1,
                maxDelaySeconds: Math.max(session.maxDelaySeconds, delaySeconds),
            } satisfies BackgroundSession)
        );
    });

export const endBackgroundSession = (appRestarted: boolean) =>
    quietly(async () => {
        // Read before anything else: updates held back by the OS can land on resume.
        const session = await read<BackgroundSession>(SESSION_KEY);
        if (!session) return;
        const lastSent = await read<Coordinate>(LAST_SENT_KEY);
        await AsyncStorage.removeItem(SESSION_KEY);

        const seconds = Math.round((Date.now() - session.startedAt) / 1000);
        if (seconds < MIN_SESSION_SECONDS) return;

        const position = await currentPosition();
        const behind =
            lastSent && position
                ? Math.round(distanceInMeters(position.lat, position.lng, lastSent.lat, lastSent.lng))
                : null;

        analyticsService.backgroundLocationSession({
            seconds,
            updates_sent: session.updatesSent,
            max_delay_seconds: session.maxDelaySeconds,
            ...(behind === null ? {} : { behind_meters: behind }),
            stalled: behind !== null && behind > STALLED_METERS ? 1 : 0,
            app_restarted: appRestarted ? 1 : 0,
        });
    });

export const clearLocationDiagnostics = () =>
    quietly(async () => {
        await AsyncStorage.removeItem(SESSION_KEY);
        await AsyncStorage.removeItem(LAST_SENT_KEY);
    });

/** The error's short code only: messages can contain the journey code. */
export const failureReason = (error: unknown): string => {
    const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
    return String(code ?? name ?? 'unknown').slice(0, 40);
};

const lastReported = new Map<string, number>();

export const reportLocationFailure = (stage: LocationFailureStage, source: LocationSource, error: unknown) => {
    const reason = failureReason(error);
    // The journey has ended: a last update arriving late isn't a problem.
    if (reason === 'not-found') return;

    const key = `${stage}:${source}:${reason}`;
    const now = Date.now();
    if (now - (lastReported.get(key) ?? -Infinity) < FAILURE_REPORT_INTERVAL_MS) return;
    lastReported.set(key, now);
    analyticsService.locationUpdateFailed(stage, source, reason);
};
