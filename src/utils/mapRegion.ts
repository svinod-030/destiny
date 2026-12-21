type Point = { lat: number; lng: number };

// About 2 km across: close enough to make out streets around a lone destination.
export const MIN_SPAN_DEGREES = 0.02;
// Room around the outermost points so their markers aren't cut off.
const PADDING = 1.3;

/** A map region centred on `center`, zoomed just far enough out to include `points`. */
export const regionAround = (center: Point, points: Point[]) => {
    const span = (offset: (p: Point) => number) =>
        Math.max(MIN_SPAN_DEGREES, 2 * PADDING * Math.max(0, ...points.map((p) => Math.abs(offset(p)))));

    return {
        latitude: center.lat,
        longitude: center.lng,
        latitudeDelta: span((p) => p.lat - center.lat),
        longitudeDelta: span((p) => p.lng - center.lng),
    };
};
