import { useState } from 'react';
import { journeyService } from '../services/journeyService';
import { analyticsService } from '../services/analyticsService';
import { Journey } from '../types/journey';

export const useJourneySync = () => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const joinJourney = async (
        journeyId: string,
        memberId: string,
        memberName: string
    ): Promise<{ journey: Journey; isNewMember: boolean } | null> => {
        setIsLoading(true);
        setError(null);
        try {
            const result = await journeyService.joinJourney(
                journeyId.trim().toUpperCase(),
                memberId,
                memberName
            );
            if (!result) {
                analyticsService.joinFailed('not_found');
                setError('Journey not found. Please check the code.');
                return null;
            }
            return result;
        } catch (e) {
            console.error('Join journey error:', e);
            analyticsService.joinFailed('error');
            setError('Failed to connect. Please try again.');
            return null;
        } finally {
            setIsLoading(false);
        }
    };

    return { joinJourney, isLoading, error };
};
