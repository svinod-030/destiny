import {
    doc,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc,
    deleteField,
    onSnapshot,
} from 'firebase/firestore';
import { db } from '../utils/firebase';
import { Journey, Destination, JourneyMember } from '../types/journey';
import { colorForId } from '../utils/color';
import { cleanJourney } from '../utils/cleanJourney';

const JOURNEYS_COLLECTION = 'journeys';

// Generates a random 6-character alphanumeric journey code
const generateJourneyId = () => {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
};

// Journeys this phone has left. An update still on its way (a route or position that
// arrives just after leaving) would otherwise put the person back, without a name.
const departed = new Set<string>();
const membership = (journeyId: string, memberId: string) => `${journeyId}/${memberId}`;

export const journeyService = {
    /**
     * Creates a new journey document in Firestore with the creator as its first member.
     * `stops` is stored in the exact order given - the caller (the creation UI) owns
     * ordering, including any manual reordering the user has done.
     * @returns The generated unique journey code
     */
    createJourney: async (
        destination: Destination,
        creatorId: string,
        creatorName: string,
        stops: Destination[] = []
    ): Promise<string> => {
        const journeyId = generateJourneyId();
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        const now = new Date().toISOString();

        const creator: JourneyMember = {
            id: creatorId,
            name: creatorName,
            color: colorForId(creatorId),
            isCreator: true,
            lat: null,
            lng: null,
            heading: null,
            hasArrived: false,
            arrivedAt: null,
            updatedAt: null,
        };

        const journey: Journey = {
            id: journeyId,
            destination,
            stops,
            creatorId,
            createdAt: now,
            lastUpdatedAt: now,
            members: { [creatorId]: creator },
        };

        await setDoc(journeyRef, journey);
        return journeyId;
    },

    /**
     * Adds a member to an existing journey. Returns the journey and whether this call added
     * the member (false for a rejoin), or null if the journey doesn't exist.
     */
    joinJourney: async (
        journeyId: string,
        memberId: string,
        memberName: string
    ): Promise<{ journey: Journey; isNewMember: boolean } | null> => {
        departed.delete(membership(journeyId, memberId));
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        const snapshot = await getDoc(journeyRef);
        if (!snapshot.exists()) return null;

        const journey = snapshot.data() as Journey;
        // An entry with no name is a leftover from a late update, not a member.
        const isNewMember = !journey.members[memberId]?.name;
        if (isNewMember) {
            const member: JourneyMember = {
                id: memberId,
                name: memberName,
                color: colorForId(memberId),
                isCreator: false,
                lat: null,
                lng: null,
                heading: null,
                hasArrived: false,
                arrivedAt: null,
                updatedAt: null,
            };

            await updateDoc(journeyRef, {
                [`members.${memberId}`]: member,
                lastUpdatedAt: new Date().toISOString(),
            });

            journey.members[memberId] = member;
        }

        return { journey, isNewMember };
    },

    /**
     * Updates the calling member's own location within a journey. `hasArrived` is
     * one-way (once true, later calls with `false` never clear it) - it marks the
     * one-time "reached the destination" milestone, not a live in/out geofence.
     */
    updateMemberLocation: async (
        journeyId: string,
        memberId: string,
        lat: number,
        lng: number,
        heading?: number | null,
        hasArrived?: boolean,
        etaSeconds?: number | null,
        remainingMeters?: number | null,
        routeKey?: string
    ): Promise<void> => {
        if (departed.has(membership(journeyId, memberId))) return;
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        const now = new Date().toISOString();

        const updates: Record<string, unknown> = {
            [`members.${memberId}.lat`]: lat,
            [`members.${memberId}.lng`]: lng,
            [`members.${memberId}.heading`]: heading ?? null,
            [`members.${memberId}.updatedAt`]: now,
            [`members.${memberId}.etaSeconds`]: hasArrived ? 0 : etaSeconds ?? null,
            [`members.${memberId}.remainingMeters`]: hasArrived ? 0 : remainingMeters ?? null,
            [`members.${memberId}.routeKey`]: routeKey ?? null,
            lastUpdatedAt: now,
        };
        if (hasArrived) {
            updates[`members.${memberId}.hasArrived`] = true;
            updates[`members.${memberId}.arrivedAt`] = now;
        }

        await updateDoc(journeyRef, updates);
    },

    /**
     * Updates only the road distance and time left, without touching the position: used
     * when a new route arrives, so someone standing still doesn't have to move first.
     */
    updateMemberProgress: async (
        journeyId: string,
        memberId: string,
        etaSeconds: number,
        remainingMeters: number,
        routeKey?: string
    ): Promise<void> => {
        if (departed.has(membership(journeyId, memberId))) return;
        await updateDoc(doc(db, JOURNEYS_COLLECTION, journeyId), {
            [`members.${memberId}.etaSeconds`]: etaSeconds,
            [`members.${memberId}.remainingMeters`]: remainingMeters,
            [`members.${memberId}.routeKey`]: routeKey ?? null,
        });
    },

    /**
     * Removes the calling member from a journey.
     */
    leaveJourney: async (journeyId: string, memberId: string): Promise<void> => {
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        departed.add(membership(journeyId, memberId));
        try {
            await updateDoc(journeyRef, {
                [`members.${memberId}`]: deleteField(),
                lastUpdatedAt: new Date().toISOString(),
            });
        } catch (error) {
            // Still in the journey, so keep sharing.
            departed.delete(membership(journeyId, memberId));
            throw error;
        }
    },

    /**
     * Ends a journey (creator only, enforced by Firestore rules) by deleting its document.
     * Subscribers naturally see this as a "not found" event.
     */
    endJourney: async (journeyId: string): Promise<void> => {
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        await deleteDoc(journeyRef);
    },

    /**
     * Replaces a journey's destination and intermediate stops together (creator
     * only, enforced by Firestore rules - members may only touch their own
     * `members` entry). The caller owns ordering, same as `createJourney`.
     */
    updateRoute: async (journeyId: string, destination: Destination, stops: Destination[]): Promise<void> => {
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        await updateDoc(journeyRef, {
            destination,
            stops,
            lastUpdatedAt: new Date().toISOString(),
        });
    },

    /**
     * Subscribes to real-time updates for a journey.
     * @returns An unsubscribe function
     */
    subscribeToJourney: (
        journeyId: string,
        onUpdate: (journey: Journey) => void,
        onError?: (error: Error) => void
    ) => {
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);

        return onSnapshot(
            journeyRef,
            (snapshot) => {
                if (snapshot.exists()) {
                    onUpdate(cleanJourney(snapshot.data() as Journey));
                } else if (onError) {
                    onError(new Error('Journey not found'));
                }
            },
            (error) => {
                if (onError) onError(error);
            }
        );
    },

    /**
     * Fetches a journey once without subscribing.
     */
    getJourney: async (journeyId: string): Promise<Journey | null> => {
        const journeyRef = doc(db, JOURNEYS_COLLECTION, journeyId);
        const snapshot = await getDoc(journeyRef);
        return snapshot.exists() ? cleanJourney(snapshot.data() as Journey) : null;
    },
};
