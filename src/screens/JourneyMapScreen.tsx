import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ActivityIndicator,
    Alert,
    Modal,
    ScrollView,
    NativeSyntheticEvent,
    NativeScrollEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { StaticMarker } from '../components/StaticMarker';
import { MemberPin, PIN_ANCHOR, FLAG_ANCHOR } from '../components/MapPin';
import { ShareIcon, LocateIcon } from '../components/MapControlIcons';
import { memberPinImage, destinationFlagImage } from '../utils/markerImages';
import { Ionicons } from '@expo/vector-icons';
import { journeyService } from '../services/journeyService';
import { journeyHistoryService } from '../services/journeyHistoryService';
import { useAuthStore } from '../store/useAuthStore';
import { useJourneyStore } from '../store/useJourneyStore';
import { useJourneyHistoryStore } from '../store/useJourneyHistoryStore';
import { useLiveLocation } from '../hooks/useLiveLocation';
import { Journey } from '../types/journey';
import { distanceViaStops, formatDistance, formatDuration } from '../utils/geo';
import { ShareJourneyCard } from '../components/ShareJourneyCard';
import { MemberListItem } from '../components/MemberListItem';
import { EditStopsModal } from '../components/EditStopsModal';
import { RouteList } from '../components/RouteList';
import { BackgroundLocationDisclosureModal } from '../components/BackgroundLocationDisclosureModal';
import { SlidingPanel } from '../components/SlidingPanel';
import { useThemeColors } from '../utils/theme';
import { showArrivalNotification, showMemberJoinedNotification, showMemberLeftNotification } from '../utils/journeyNotification';
import { toHistoryMembers } from '../utils/historyMembers';
import { openDirections } from '../utils/openDirections';
import { useJourneyRoute } from '../hooks/useJourneyRoute';
import { analyticsService } from '../services/analyticsService';
import AdBanner from '../components/AdBanner';

const getFitCoordinates = (journey: Journey) => [
    { latitude: journey.destination.lat, longitude: journey.destination.lng },
    ...(journey.stops ?? []).map((s) => ({ latitude: s.lat, longitude: s.lng })),
    ...Object.values(journey.members)
        .filter((m) => m.lat != null && m.lng != null)
        .map((m) => ({ latitude: m.lat as number, longitude: m.lng as number })),
];

export default function JourneyMapScreen({ navigation }: any) {
    const mapRef = useRef<MapView>(null);
    const journeyRef = useRef<Journey | null>(null);
    const hasFitToMembers = useRef(false);
    const calloutMarkerRefs = useRef<Map<string, any>>(new Map()).current;

    const { uid } = useAuthStore();
    const { journeyId, role, clear } = useJourneyStore();
    const addHistoryEntry = useJourneyHistoryStore((state) => state.addEntry);
    const colors = useThemeColors();

    const [journey, setJourney] = useState<Journey | null>(null);
    const [connectionError, setConnectionError] = useState<string | null>(null);
    const [shareVisible, setShareVisible] = useState(false);
    const [editStopsVisible, setEditStopsVisible] = useState(false);
    const [isEnding, setIsEnding] = useState(false);
    const [activeTab, setActiveTab] = useState<'members' | 'route'>('members');
    const [panelExpanded, setPanelExpanded] = useState(false);
    const listRef = useRef<ScrollView>(null);
    const listAtTop = useRef(true);

    const { route } = useJourneyRoute(journey, uid);

    const { permissionDenied, showBackgroundPrompt, enableBackgroundTracking, dismissBackgroundPrompt } = useLiveLocation({
        journeyId,
        memberId: uid,
        enabled: !!journeyId,
        destination: journey ? { lat: journey.destination.lat, lng: journey.destination.lng } : null,
    });

    const syncHistory = (updated: Journey) => {
        if (!uid) return;
        const members = toHistoryMembers(updated.members);
        const stops = updated.stops ?? [];
        addHistoryEntry({
            id: updated.id,
            destination: updated.destination,
            stops,
            role: role || 'member',
            status: 'active',
            startedAt: updated.createdAt,
            members,
        });
        journeyHistoryService.updateLiveFields(uid, updated.id, { members, stops }).catch((error) => {
            console.error('Failed to sync journey history:', error);
        });
    };

    useEffect(() => {
        if (!journeyId) return;

        const unsubscribe = journeyService.subscribeToJourney(
            journeyId,
            (updated) => {
                const previous = journeyRef.current;
                if (previous) {
                    Object.values(updated.members).forEach((member) => {
                        const justArrived = member.hasArrived && !previous.members[member.id]?.hasArrived;
                        if (justArrived) {
                            showArrivalNotification(member.name, member.id === uid);
                        }

                        const justJoined = !previous.members[member.id];
                        if (justJoined && member.id !== uid) {
                            showMemberJoinedNotification(member.name);
                        }
                    });

                    // The journey creator ending it for everyone deletes the whole
                    // document (handled below via the not-found callback), not this
                    // update path - so any member missing here voluntarily left.
                    Object.values(previous.members).forEach((member) => {
                        const justLeft = !updated.members[member.id];
                        if (justLeft && member.id !== uid) {
                            showMemberLeftNotification(member.name);
                        }
                    });
                }
                const membersChanged =
                    !!previous &&
                    Object.keys(previous.members).sort().join() !== Object.keys(updated.members).sort().join();
                const stopsChanged =
                    !!previous && JSON.stringify(previous.stops ?? []) !== JSON.stringify(updated.stops ?? []);
                // The first snapshot syncs too: people may have left while this screen was closed.
                if (!previous || membersChanged || stopsChanged) {
                    syncHistory(updated);
                }
                journeyRef.current = updated;
                setJourney(updated);
            },
            () => {
                const ended = journeyRef.current;
                if (ended) {
                    addHistoryEntry({
                        id: ended.id,
                        destination: ended.destination,
                        stops: ended.stops ?? [],
                        role: role || 'member',
                        status: 'ended',
                        startedAt: ended.createdAt,
                        endedAt: new Date().toISOString(),
                        members: toHistoryMembers(ended.members),
                    });
                    if (uid) {
                        journeyHistoryService.markEnded(uid, ended.id).catch((error) => {
                            console.error('Failed to mark journey history as ended:', error);
                        });
                    }
                }
                setConnectionError('This journey has ended.');
                clear();
            }
        );

        return () => unsubscribe();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [journeyId]);

    useEffect(() => {
        if (!journey || hasFitToMembers.current) return;
        const coords = getFitCoordinates(journey);
        if (coords.length === 0) return;
        hasFitToMembers.current = true;
        mapRef.current?.fitToCoordinates(coords, {
            edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
            animated: true,
        });
    }, [journey]);

    useEffect(() => {
        if (permissionDenied) {
            Alert.alert(
                'Location permission needed',
                'Allow RoadTrip to access your location so the group can see you on the map.'
            );
        }
    }, [permissionDenied]);

    const changePanel = (expanded: boolean) => {
        setPanelExpanded(expanded);
        // The list only scrolls while expanded, so don't leave it part-way down.
        if (!expanded) listRef.current?.scrollTo({ y: 0, animated: false });
    };

    const showTab = (tab: 'members' | 'route') => {
        listAtTop.current = true;
        setActiveTab(tab);
    };

    const listScrollProps = {
        ref: listRef,
        scrollEnabled: panelExpanded,
        overScrollMode: 'never' as const,
        bounces: false,
        scrollEventThrottle: 16,
        onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            listAtTop.current = e.nativeEvent.contentOffset.y <= 0;
        },
    };

    const handleFocusPoint = (point: { lat: number; lng: number }, key: string) => {
        // The map has to be visible to show the point.
        changePanel(false);

        // Pan (not zoom) so the point is on-screen without disturbing the
        // user's current zoom level.
        mapRef.current?.animateCamera(
            { center: { latitude: point.lat, longitude: point.lng } },
            { duration: 400 }
        );

        // Selecting from the list doesn't count as tapping the marker itself,
        // so the callout (which shows its title) needs to be opened explicitly.
        // (A scale-pulse used to highlight the marker too, but react-native-maps
        // renders custom marker content as a static bitmap snapshot, and animating
        // a transform on it forces a re-snapshot mid-animation that rendered as
        // inconsistent clipped/partial circles across devices - the callout alone
        // is a reliable, native way to draw attention to the right marker.)
        calloutMarkerRefs.get(key)?.showCallout();
    };

    const handleRecenter = () => {
        if (!journey) return;
        const coords = getFitCoordinates(journey);
        if (coords.length === 0) return;
        mapRef.current?.fitToCoordinates(coords, {
            edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
            animated: true,
        });
    };

    const handleEndOrLeave = () => {
        if (!journeyId || !uid || !journey) return;
        const isCreator = role === 'creator';

        Alert.alert(
            isCreator ? 'End journey?' : 'Leave journey?',
            isCreator
                ? 'This will end the journey for everyone in the group.'
                : 'You can rejoin later using the same code if the journey is still active.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: isCreator ? 'End' : 'Leave',
                    style: 'destructive',
                    onPress: async () => {
                        setIsEnding(true);
                        try {
                            if (isCreator) {
                                await journeyService.endJourney(journeyId);
                                analyticsService.journeyEnded(Object.keys(journey.members).length);
                            } else {
                                await journeyService.leaveJourney(journeyId, uid);
                                analyticsService.journeyLeft();
                            }
                            addHistoryEntry({
                                id: journey.id,
                                destination: journey.destination,
                                stops: journey.stops ?? [],
                                role: role || 'member',
                                status: 'ended',
                                startedAt: journey.createdAt,
                                endedAt: new Date().toISOString(),
                                members: toHistoryMembers(journey.members),
                            });
                            journeyHistoryService.markEnded(uid, journey.id).catch((error) => {
                                console.error('Failed to mark journey history as ended:', error);
                            });
                            clear();
                            // navigate('HomeTabs') can push a new instance on top instead of
                            // popping back to the existing one, since HomeTabs is a nested
                            // tab navigator - leaving this screen reachable via the header's
                            // back button even though the journey it shows has just ended.
                            // popToTop() unconditionally collapses the stack back to the root.
                            navigation.popToTop();
                        } catch (error) {
                            console.error('Failed to end/leave journey:', error);
                            Alert.alert('Error', 'Something went wrong. Please try again.');
                        } finally {
                            setIsEnding(false);
                        }
                    },
                },
            ]
        );
    };

    if (connectionError) {
        return (
            <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900 justify-center items-center px-8">
                <Ionicons name="flag" size={64} color={colors.textSecondary} />
                <Text className="text-gray-900 dark:text-white text-xl font-bold mt-4 text-center">{connectionError}</Text>
                <TouchableOpacity
                    onPress={() => navigation.popToTop()}
                    className="mt-8 bg-ocean-600 px-8 py-4 rounded-2xl active:bg-ocean-700"
                >
                    <Text className="text-white font-bold uppercase tracking-widest">Back Home</Text>
                </TouchableOpacity>
            </SafeAreaView>
        );
    }

    if (!journey) {
        return (
            <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900 justify-center items-center">
                <ActivityIndicator size="large" color="#0B74B1" />
                <Text className="text-gray-500 dark:text-gray-400 mt-4">Connecting to journey…</Text>
            </SafeAreaView>
        );
    }

    // Closest to finishing first, measured along the stops still ahead (same measure the
    // rows show) rather than straight to the destination.
    const remaining = (m: { lat: number | null; lng: number | null; remainingMeters?: number | null }) =>
        m.remainingMeters ??
        distanceViaStops({ lat: m.lat as number, lng: m.lng as number }, journey.stops ?? [], journey.destination);
    const members = Object.values(journey.members).sort((a, b) => {
        if (a.lat == null || a.lng == null) return 1;
        if (b.lat == null || b.lng == null) return -1;
        return remaining(a) - remaining(b);
    });

    // The header follows the viewer's live progress; the fetched route is only refreshed
    // now and then.
    const me = uid ? journey.members[uid] : undefined;
    const headerDistance = me?.remainingMeters ?? route?.distanceMeters;
    const headerDuration = me?.etaSeconds ?? route?.durationSeconds;

    return (
        <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900" edges={['bottom', 'left', 'right']}>
            <SlidingPanel
                expanded={panelExpanded}
                onExpandedChange={changePanel}
                contentAtTop={listAtTop}
                background={
                    <View style={{ flex: 1 }}>
                        <MapView
                            ref={mapRef}
                            style={{ flex: 1 }}
                            initialRegion={{
                                latitude: journey.destination.lat,
                                longitude: journey.destination.lng,
                                latitudeDelta: 0.05,
                                longitudeDelta: 0.05,
                            }}
                        >
                            {route && route.coordinates.length > 1 && (
                                <Polyline
                                    coordinates={route.coordinates}
                                    strokeColor="#0B74B1"
                                    strokeWidth={5}
                                    lineCap="round"
                                    lineJoin="round"
                                />
                            )}
                            <StaticMarker
                                appearanceKey="destination"
                                ref={(ref) => {
                                    if (ref) calloutMarkerRefs.set('destination', ref);
                                }}
                                coordinate={{ latitude: journey.destination.lat, longitude: journey.destination.lng }}
                                title={journey.destination.name}
                                description="Tap for directions"
                                onCalloutPress={() => openDirections(journey.destination.lat, journey.destination.lng)}
                                anchor={FLAG_ANCHOR}
                                image={destinationFlagImage}
                            />
                            {(journey.stops ?? []).map((stop, index) => (
                                <StaticMarker
                                    key={`${stop.lat}-${stop.lng}-${index}`}
                                    appearanceKey={`stop-${index}`}
                                    ref={(ref) => {
                                        if (ref) calloutMarkerRefs.set(`stop-${index}`, ref);
                                    }}
                                    coordinate={{ latitude: stop.lat, longitude: stop.lng }}
                                    title={stop.name}
                                    description="Tap for directions"
                                    onCalloutPress={() => openDirections(stop.lat, stop.lng)}
                                >
                                    <View
                                        style={{
                                            width: 28,
                                            height: 28,
                                            borderRadius: 14,
                                            backgroundColor: '#f97316',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            borderWidth: 2,
                                            borderColor: '#fff',
                                            overflow: 'hidden',
                                        }}
                                    >
                                        <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 12 }} allowFontScaling={false}>
                                            {index + 1}
                                        </Text>
                                    </View>
                                </StaticMarker>
                            ))}
                            {members
                                .filter((m) => m.lat != null && m.lng != null)
                                .map((m) => (
                                    <StaticMarker
                                        key={m.id}
                                        appearanceKey={`${m.id}-${m.color}`}
                                        ref={(ref) => {
                                            if (ref) calloutMarkerRefs.set(m.id, ref);
                                        }}
                                        title={m.name}
                                        description={m.id === uid ? undefined : 'Tap for directions'}
                                        onCalloutPress={
                                            m.id === uid ? undefined : () => openDirections(m.lat as number, m.lng as number)
                                        }
                                        coordinate={{ latitude: m.lat as number, longitude: m.lng as number }}
                                        anchor={PIN_ANCHOR}
                                        image={memberPinImage(m.color)}
                                    >
                                        {/* Only for a colour with no pre-rendered image */}
                                        {!memberPinImage(m.color) && <MemberPin color={m.color} />}
                                    </StaticMarker>
                                ))}
                        </MapView>

                        <View className="absolute top-4 right-4 gap-3 items-end">
                            <TouchableOpacity
                                onPress={() => {
                                    analyticsService.inviteOpened();
                                    setShareVisible(true);
                                }}
                                accessibilityRole="button"
                                accessibilityLabel="Share journey invite"
                                accessibilityHint="Opens your journey code and QR code to share with others"
                                className="flex-row items-center bg-white/90 dark:bg-gray-900/90 pl-3 pr-4 py-2.5 rounded-full border border-gray-200 dark:border-gray-700"
                            >
                                <ShareIcon size={20} />
                                <Text
                                    numberOfLines={1}
                                    allowFontScaling={false}
                                    className="text-ocean-600 dark:text-ocean-400 font-bold ml-1.5 text-sm"
                                >
                                    Share
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={handleRecenter}
                                accessibilityRole="button"
                                accessibilityLabel="Recenter map"
                                className="bg-white/90 dark:bg-gray-900/90 p-3 rounded-full border border-gray-200 dark:border-gray-700"
                            >
                                <LocateIcon size={22} />
                            </TouchableOpacity>
                        </View>
                            </View>
                        }
                header={
                    <>
                        <View className="px-4 pt-1 pb-2 flex-row items-center justify-between">
                            <View className="flex-1 mr-3">
                                <Text
                                    className="text-gray-900 dark:text-white text-lg font-bold"
                                    numberOfLines={1}
                                >
                                    {journey.destination.name}
                                </Text>
                                <Text className="text-gray-500 text-xs uppercase tracking-widest">
                                    {members.length} {members.length === 1 ? 'member' : 'members'}
                                    {(journey.stops?.length ?? 0) > 0
                                        ? ` · ${journey.stops.length} ${journey.stops.length === 1 ? 'stop' : 'stops'}`
                                        : ''}
                                </Text>
                                {route && headerDistance != null && headerDuration != null && (
                                    <Text
                                        className="text-ocean-600 dark:text-ocean-400 text-xs font-bold mt-0.5"
                                        numberOfLines={1}
                                    >
                                        {formatDuration(headerDuration)} · {formatDistance(headerDistance)} to
                                        destination
                                        {(journey.stops?.length ?? 0) > 0 ? ' via stops' : ''}
                                    </Text>
                                )}
                            </View>
                            <TouchableOpacity
                                onPress={handleEndOrLeave}
                                disabled={isEnding}
                                className="bg-red-600/20 border border-red-600/40 px-4 py-2 rounded-xl flex-shrink-0"
                            >
                                {isEnding ? (
                                    <ActivityIndicator color="#ef4444" size="small" />
                                ) : (
                                    <Text className="text-red-500 font-bold text-sm">
                                        {role === 'creator' ? 'End' : 'Leave'}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        </View>

                        <View className="flex-row mx-4 mb-2 bg-gray-100 dark:bg-gray-800 rounded-2xl p-1">
                            <TouchableOpacity
                                onPress={() => showTab('members')}
                                className={`flex-1 flex-row items-center justify-center py-2.5 rounded-xl ${activeTab === 'members' ? 'bg-white dark:bg-gray-700' : ''
                                    }`}
                            >
                                <Ionicons name="people" size={16} color={activeTab === 'members' ? '#0B74B1' : colors.textSecondary} />
                                <Text
                                    className={`ml-1.5 font-bold text-xs uppercase tracking-wider ${activeTab === 'members' ? 'text-ocean-600 dark:text-ocean-400' : 'text-gray-500 dark:text-gray-400'
                                        }`}
                                >
                                    Members
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => showTab('route')}
                                className={`flex-1 flex-row items-center justify-center py-2.5 rounded-xl ${activeTab === 'route' ? 'bg-white dark:bg-gray-700' : ''
                                    }`}
                            >
                                <Ionicons name="map" size={16} color={activeTab === 'route' ? '#0B74B1' : colors.textSecondary} />
                                <Text
                                    className={`ml-1.5 font-bold text-xs uppercase tracking-wider ${activeTab === 'route' ? 'text-ocean-600 dark:text-ocean-400' : 'text-gray-500 dark:text-gray-400'
                                        }`}
                                >
                                    Route
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </>
                }
            >
                {activeTab === 'members' ? (
                    <View className="flex-1">
                    <View className="flex-row items-center px-5 pb-2">
                        <Ionicons name="information-circle-outline" size={14} color={colors.textSecondary} />
                        <Text className="text-gray-500 dark:text-gray-400 text-[11px] ml-1.5 flex-1">
                            Tap a member to find them on the map, or Directions to navigate to them in Maps.
                        </Text>
                    </View>
                    <ScrollView {...listScrollProps} className="px-4" contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
                        {members.map((member) => (
                            <MemberListItem
                                key={member.id}
                                member={member}
                                destination={journey.destination}
                                isSelf={member.id === uid}
                                stops={journey.stops ?? []}
                                route={member.id === uid ? route : null}
                                onPress={
                                    member.lat != null && member.lng != null
                                        ? () => handleFocusPoint({ lat: member.lat as number, lng: member.lng as number }, member.id)
                                        : undefined
                                }
                                onNavigate={
                                    member.id !== uid && member.lat != null && member.lng != null
                                        ? () => openDirections(member.lat as number, member.lng as number)
                                        : undefined
                                }
                            />
                        ))}
                    </ScrollView>
                    </View>
                ) : (
                    <View className="flex-1">
                        {role === 'creator' && (
                            <View className="px-4 pb-2">
                                <TouchableOpacity
                                    onPress={() => setEditStopsVisible(true)}
                                    className="flex-row items-center justify-center bg-ocean-600/10 border border-ocean-600/30 rounded-xl py-2.5"
                                >
                                    <Ionicons name="create-outline" size={16} color="#0B74B1" />
                                    <Text className="text-ocean-600 dark:text-ocean-400 font-bold text-xs uppercase tracking-wider ml-1.5">
                                        Edit Route
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    <View className="flex-row items-center px-5 pb-2">
                        <Ionicons name="information-circle-outline" size={14} color={colors.textSecondary} />
                        <Text className="text-gray-500 dark:text-gray-400 text-[11px] ml-1.5 flex-1">
                            Tap a stop to find it on the map, or Directions to navigate there in Maps.
                        </Text>
                    </View>
                        <ScrollView {...listScrollProps} className="px-4" contentContainerStyle={{ paddingBottom: 16 }}>
                            <RouteList
                                destination={journey.destination}
                                stops={journey.stops ?? []}
                                onSelect={handleFocusPoint}
                                onNavigate={(point) => openDirections(point.lat, point.lng)}
                            />
                        </ScrollView>
                    </View>
                )}
            </SlidingPanel>

            <AdBanner />

            <Modal visible={shareVisible} transparent animationType="fade" onRequestClose={() => setShareVisible(false)}>
                <View className="flex-1 bg-black/70 justify-center items-center px-6">
                    <ShareJourneyCard journeyId={journey.id} onClose={() => setShareVisible(false)} />
                </View>
            </Modal>

            {role === 'creator' && (
                <EditStopsModal
                    visible={editStopsVisible}
                    onClose={() => setEditStopsVisible(false)}
                    journeyId={journey.id}
                    destination={journey.destination}
                    initialStops={journey.stops ?? []}
                />
            )}

            <BackgroundLocationDisclosureModal
                visible={showBackgroundPrompt}
                onAllow={() => enableBackgroundTracking()}
                onDeny={dismissBackgroundPrompt}
            />
        </SafeAreaView>
    );
}
