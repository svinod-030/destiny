import { movesPanel, settlesExpanded } from '../panelDrag';

describe('movesPanel', () => {
    test('expands on an upward drag while the map shows', () => {
        expect(movesPanel(0, -20, false, true)).toBe(true);
        expect(movesPanel(0, 20, false, true)).toBe(false);
    });

    test('collapses on a downward drag only once the list is at its top', () => {
        expect(movesPanel(0, 20, true, true)).toBe(true);
        expect(movesPanel(0, 20, true, false)).toBe(false);
        expect(movesPanel(0, -20, true, true)).toBe(false);
    });

    test('leaves taps and sideways drags alone', () => {
        expect(movesPanel(0, -3, false, true)).toBe(false);
        expect(movesPanel(40, -20, false, true)).toBe(false);
    });
});

describe('settlesExpanded', () => {
    test('follows a flick, else the nearer end', () => {
        expect(settlesExpanded(0.1, -0.8)).toBe(true);
        expect(settlesExpanded(0.9, 0.8)).toBe(false);
        expect(settlesExpanded(0.7, 0)).toBe(true);
        expect(settlesExpanded(0.3, 0)).toBe(false);
    });
});
