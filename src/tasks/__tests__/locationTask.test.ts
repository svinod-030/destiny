import * as TaskManager from 'expo-task-manager';
import '../locationTask';
import { journeyService } from '../../services/journeyService';

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(() => Promise.resolve(JSON.stringify({ journeyId: 'ABC123', memberId: 'm1' }))),
}));
jest.mock('../../services/journeyService', () => ({
    journeyService: { updateMemberLocation: jest.fn(() => Promise.resolve()) },
}));
jest.mock('../../utils/locationDiagnostics', () => ({
    recordLocationSent: jest.fn(() => Promise.resolve()),
    reportLocationFailure: jest.fn(),
}));
jest.mock('../../utils/etaAnchor', () => ({ currentProgress: jest.fn(() => Promise.resolve(null)) }));

const runTask = (TaskManager.defineTask as jest.Mock).mock.calls[0][1];

const fix = (latitude: number, timestamp: number) => ({
    coords: { latitude, longitude: 78.36, heading: 0 },
    timestamp,
});

describe('background location task', () => {
    beforeEach(() => jest.clearAllMocks());

    test('saves the newest position of a batch', async () => {
        await runTask({ data: { locations: [fix(17.1, 1000), fix(17.3, 3000), fix(17.2, 2000)] } });

        expect(journeyService.updateMemberLocation).toHaveBeenCalledTimes(1);
        expect((journeyService.updateMemberLocation as jest.Mock).mock.calls[0].slice(0, 4)).toEqual(['ABC123', 'm1', 17.3, 78.36]);
    });

    test('does nothing for an empty batch', async () => {
        await runTask({ data: { locations: [] } });

        expect(journeyService.updateMemberLocation).not.toHaveBeenCalled();
    });
});
