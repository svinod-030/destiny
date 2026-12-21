// A phone only sends a position after moving (see WATCH_OPTIONS in useLiveLocation),
// so a recent one means its owner is on the move. Long enough to ride out a slow send.
export const MOVING_MS = 60_000;

export const isMoving = (updatedAt: string | null, now: number): boolean =>
    !!updatedAt && now - new Date(updatedAt).getTime() < MOVING_MS;
