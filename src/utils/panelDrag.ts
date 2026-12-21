// Gesture rules for SlidingPanel: the list panel that can be pulled up over the map.

const DRAG_SLOP = 6;
// Points per millisecond: a quicker flick than this decides the direction by itself.
const FLICK_VELOCITY = 0.3;

/**
 * Whether a drag should move the panel rather than tap or scroll what's in it.
 * `contentAtTop` is false while the list is scrolled down, so pulling scrolls it back first.
 */
export const movesPanel = (dx: number, dy: number, expanded: boolean, contentAtTop: boolean): boolean => {
    if (Math.abs(dy) <= DRAG_SLOP || Math.abs(dy) <= Math.abs(dx)) return false;
    return expanded ? dy > 0 && contentAtTop : dy < 0;
};

/** Where the panel settles on release. `progress` runs from 0 (map showing) to 1 (map covered). */
export const settlesExpanded = (progress: number, velocityY: number): boolean => {
    if (velocityY <= -FLICK_VELOCITY) return true;
    if (velocityY >= FLICK_VELOCITY) return false;
    return progress > 0.5;
};
