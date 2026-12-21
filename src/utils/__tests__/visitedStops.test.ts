import AsyncStorage from '@react-native-async-storage/async-storage';
import { stopsToVisit } from '../visitedStops';

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
}));

const first = { lat: 17.3, lng: 78.3 };
const second = { lat: 17.4, lng: 78.4 };
const elsewhere = { lat: 17.2, lng: 78.2 };

describe('stopsToVisit', () => {
    test('drops a stop once reached, and keeps it dropped after driving on', async () => {
        expect(await stopsToVisit('A', [first, second], elsewhere)).toEqual([first, second]);
        expect(await stopsToVisit('A', [first, second], first)).toEqual([second]);
        // About 1 km past it.
        expect(await stopsToVisit('A', [first, second], { lat: 17.309, lng: 78.3 })).toEqual([second]);
    });

    test('starts afresh for another journey', async () => {
        await stopsToVisit('B', [first], first);

        expect(await stopsToVisit('C', [first], elsewhere)).toEqual([first]);
    });

    test('remembers visits saved before a restart', async () => {
        (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(
            JSON.stringify({ journeyId: 'D', stops: ['17.30000,78.30000'] })
        );

        expect(await stopsToVisit('D', [first, second], elsewhere)).toEqual([second]);
    });
});
