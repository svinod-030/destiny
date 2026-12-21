export interface Destination {
    name: string;
    lat: number;
    lng: number;
}

export interface JourneyMember {
    id: string;
    name: string;
    color: string;
    isCreator: boolean;
    lat: number | null;
    lng: number | null;
    heading?: number | null;
    hasArrived?: boolean;
    arrivedAt?: string | null;
    // Seconds of travel left to the destination as of `updatedAt`, worked out on the
    // member's own phone from its road route. Null/absent when no route is known.
    etaSeconds?: number | null;
    // Road metres left to the destination (via the stops), measured the same way.
    remainingMeters?: number | null;
    // Which route those two were measured on; they're ignored once it's been edited.
    routeKey?: string | null;
    updatedAt: string | null;
}

export interface Journey {
    id: string;
    destination: Destination;
    // Intermediate stops along the way, ordered farthest-from-destination first
    // (i.e. the order they'd naturally be visited in before the final destination).
    stops: Destination[];
    creatorId: string;
    createdAt: string;
    lastUpdatedAt: string;
    members: Record<string, JourneyMember>;
}
