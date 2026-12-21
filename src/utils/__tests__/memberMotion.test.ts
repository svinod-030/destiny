import { isMoving, MOVING_MS } from '../memberMotion';

const now = 10_000_000;
const ago = (ms: number) => new Date(now - ms).toISOString();

describe('isMoving', () => {
    test('is true just after a new position', () => {
        expect(isMoving(ago(5_000), now)).toBe(true);
    });

    test('is false once no new position has arrived for a while', () => {
        expect(isMoving(ago(MOVING_MS), now)).toBe(false);
        expect(isMoving(null, now)).toBe(false);
    });
});
