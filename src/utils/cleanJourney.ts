import { Journey, JourneyMember } from '../types/journey';
import { distanceInMeters, hasArrived } from './geo';
import { routeKeyFor } from './routeRefresh';

/** Removes what in a journey document can't be shown as it stands. */
export const cleanJourney = (journey: Journey): Journey => {
    const routeKey = routeKeyFor(journey.stops ?? [], journey.destination);
    const { lat, lng } = journey.destination;

    const clean = (member: JourneyMember): JourneyMember => {
        const hasFigures = member.remainingMeters != null || member.etaSeconds != null;
        if (!hasFigures || member.routeKey === routeKey) return member;
        // Being at the destination is still zero left, whatever it was measured on.
        const atDestination =
            member.remainingMeters === 0 &&
            member.lat != null &&
            member.lng != null &&
            hasArrived(distanceInMeters(member.lat, member.lng, lat, lng));
        // Measured on a route that has since been edited.
        return atDestination ? member : { ...member, remainingMeters: null, etaSeconds: null };
    };

    // An update that lands after someone leaves re-creates their entry with no name.
    const members = Object.entries(journey.members ?? {})
        .filter(([, member]) => !!member?.name)
        .map(([id, member]) => [id, clean(member)] as const);

    return { ...journey, members: Object.fromEntries(members) };
};
