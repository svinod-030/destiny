import { LatLng } from './polyline';

interface Point {
    lat: number;
    lng: number;
}

// Farther than this from the route line and the person has taken a different road. It's
// generous because the line is Google's simplified overview, not every bend of the road.
export const OFF_ROUTE_METERS = 200;
const BACKTRACK_SLACK_METERS = 200;

const METERS_PER_DEG_LAT = 110_540;
const METERS_PER_DEG_LNG = 111_320;

/**
 * How far along a route line a position is, or null when it isn't on the line at all.
 *
 * A route can pass the same place twice (out to a stop and back along the same road), so
 * `previousAlongMeters` picks the pass the person is actually on: the first one that
 * isn't well behind where they had already got to.
 */
export const progressOnPath = (
    path: LatLng[],
    pos: Point,
    previousAlongMeters = 0
): { alongMeters: number; totalMeters: number } | null => {
    const lngScale = METERS_PER_DEG_LNG * Math.cos((pos.lat * Math.PI) / 180);
    // Flat x/y in metres around the position; accurate enough at these distances.
    const points = path.map((p) => ({
        x: (p.longitude - pos.lng) * lngScale,
        y: (p.latitude - pos.lat) * METERS_PER_DEG_LAT,
    }));

    // Each run is one pass of the line near the position.
    const passes: { alongMeters: number; offsetMeters: number; endMeters: number }[] = [];
    let total = 0;
    let inPass = false;

    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const dx = points[i].x - a.x;
        const dy = points[i].y - a.y;
        const length = Math.hypot(dx, dy);
        const t = length === 0 ? 0 : Math.min(1, Math.max(0, -(a.x * dx + a.y * dy) / (length * length)));
        const offset = Math.hypot(a.x + t * dx, a.y + t * dy);

        if (offset <= OFF_ROUTE_METERS) {
            const here = { alongMeters: total + t * length, offsetMeters: offset, endMeters: total + length };
            if (!inPass) passes.push(here);
            else {
                const pass = passes[passes.length - 1];
                pass.endMeters = here.endMeters;
                if (offset < pass.offsetMeters) {
                    pass.offsetMeters = offset;
                    pass.alongMeters = here.alongMeters;
                }
            }
        }
        inPass = offset <= OFF_ROUTE_METERS;
        total += length;
    }

    const pass =
        passes.find((p) => p.endMeters >= previousAlongMeters - BACKTRACK_SLACK_METERS) ?? passes[passes.length - 1];
    return pass ? { alongMeters: pass.alongMeters, totalMeters: total } : null;
};
