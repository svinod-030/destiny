import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { JourneyMember, Destination } from '../types/journey';
import { distanceInMeters, distanceViaStops, formatDistance, formatDuration, hasArrived, stopsAheadOf } from '../utils/geo';
import { getInitials } from '../utils/color';
import { isMoving } from '../utils/memberMotion';

interface MemberListItemProps {
    member: JourneyMember;
    destination: Destination;
    isSelf: boolean;
    // Journey stops, in visiting order. The distance shown follows the stops still ahead
    // of this member instead of cutting straight to the destination.
    stops?: Destination[];
    // The viewer's own road route, used on their row until their first progress update.
    route?: { distanceMeters: number; durationSeconds: number } | null;
    onPress?: () => void;
    // When given, shows a directions button that opens this member's location in Maps.
    onNavigate?: () => void;
}

// A travel time is only believable while the member's phone is still reporting; after
// this long without an update (phone off, no signal) it's hidden rather than shown stale.
const ETA_FRESH_MS = 15 * 60_000;

export const MemberListItem: React.FC<MemberListItemProps> = ({ member, destination, isSelf, stops = [], route, onPress, onNavigate }) => {
    const hasLocation = member.lat != null && member.lng != null;
    const here = hasLocation ? { lat: member.lat as number, lng: member.lng as number } : null;
    // Arrival is about the destination itself, whatever the path to it.
    const directMeters = here ? distanceInMeters(here.lat, here.lng, destination.lat, destination.lng) : null;
    const arrived = directMeters != null && hasArrived(directMeters);

    // Turns the signal yellow once new positions stop coming in.
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 10_000);
        return () => clearInterval(timer);
    }, []);

    let statusLabel = 'Waiting for location…';
    // Null when there's nothing to signal: no location yet, or already there.
    let moving: boolean | null = null;
    if (here && directMeters != null) {
        if (arrived) {
            statusLabel = 'Arrived';
        } else {
            moving = isMoving(member.updatedAt, now);
            const updatedMs = member.updatedAt ? new Date(member.updatedAt).getTime() : 0;
            const age = Math.max(0, now - updatedMs);

            if (member.remainingMeters != null) {
                // Measured along the road by that member's own phone.
                statusLabel = formatDistance(member.remainingMeters);
                if (member.etaSeconds != null && age <= ETA_FRESH_MS) {
                    statusLabel += ` · ${formatDuration(member.etaSeconds)}`;
                }
            } else if (isSelf && route) {
                statusLabel = `${formatDistance(route.distanceMeters)} · ${formatDuration(route.durationSeconds)}`;
            } else {
                // No road figure from them (no route yet, or an older app): straight lines.
                const stopsLeft = stopsAheadOf(here, stops, destination).length;
                const meters = stopsLeft > 0 ? distanceViaStops(here, stops, destination) : directMeters;
                statusLabel = `~${formatDistance(meters)}${stopsLeft > 0 ? ' via stops' : ''}`;
            }
        }
    }

    const Row = onPress ? TouchableOpacity : View;

    return (
        <Row
            onPress={onPress}
            activeOpacity={onPress ? 0.7 : undefined}
            className="flex-row items-center bg-white dark:bg-gray-800 px-4 py-3 rounded-2xl border border-gray-200 dark:border-gray-700"
        >
            <View className="mr-3">
                <View
                    style={{ backgroundColor: member.color }}
                    className="w-10 h-10 rounded-full items-center justify-center"
                >
                    <Text className="text-white font-bold">{getInitials(member.name)}</Text>
                </View>
                {moving !== null && (
                    <View
                        accessible
                        accessibilityLabel={moving ? 'Moving' : 'Not moving'}
                        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-gray-800 ${
                            moving ? 'bg-green-500' : 'bg-amber-400'
                        }`}
                    />
                )}
            </View>
            <View className="flex-1">
                <Text className="text-gray-900 dark:text-white font-bold text-base">
                    {member.name}
                    {isSelf ? ' (You)' : ''}
                    {member.isCreator ? ' · Creator' : ''}
                </Text>
                <Text
                    className={
                        arrived
                            ? 'text-green-600 dark:text-green-400 text-sm font-bold'
                            : 'text-gray-500 dark:text-gray-400 text-sm'
                    }
                >
                    {statusLabel}
                </Text>
            </View>
            {onNavigate ? (
                <TouchableOpacity
                    onPress={onNavigate}
                    accessibilityRole="button"
                    accessibilityLabel={`Directions to ${member.name}`}
                    className="flex-row items-center bg-ocean-600 pl-2.5 pr-3 py-1.5 rounded-full active:bg-ocean-700 ml-2"
                >
                    <Ionicons name="navigate" size={14} color="#fff" />
                </TouchableOpacity>
            ) : (
                onPress && <Ionicons name="locate-outline" size={18} color="#9ca3af" />
            )}
        </Row>
    );
};
