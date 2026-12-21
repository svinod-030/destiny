import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, PanResponderGestureState, TouchableOpacity, View } from 'react-native';
import { movesPanel, settlesExpanded } from '../utils/panelDrag';

// How much of the height the map keeps while the panel is down.
const MAP_SHARE = 0.6;

interface SlidingPanelProps {
    background: React.ReactNode;
    // Always draggable.
    header: React.ReactNode;
    // Draggable while `contentAtTop` says its list isn't scrolled down.
    children: React.ReactNode;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
    contentAtTop: React.RefObject<boolean>;
}

export const SlidingPanel: React.FC<SlidingPanelProps> = ({
    background,
    header,
    children,
    expanded,
    onExpandedChange,
    contentAtTop,
}) => {
    const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;
    const height = useRef(0);
    // The responders are created once, so they read the latest props through refs.
    const latest = useRef({ expanded, onExpandedChange });
    latest.current = { expanded, onExpandedChange };

    const settle = (toExpanded: boolean) =>
        Animated.spring(progress, {
            toValue: toExpanded ? 1 : 0,
            bounciness: 0,
            // Animates layout (`top`), which the native driver can't.
            useNativeDriver: false,
        }).start();

    useEffect(() => {
        settle(expanded);
    }, [expanded]);

    const createResponder = (atTop: () => boolean) => {
        let from = 0;
        const progressAt = ({ dy }: PanResponderGestureState) =>
            Math.min(1, Math.max(0, from - dy / (height.current * MAP_SHARE || 1)));
        const release = (gesture: PanResponderGestureState) => {
            const next = settlesExpanded(progressAt(gesture), gesture.vy);
            settle(next);
            latest.current.onExpandedChange(next);
        };

        return PanResponder.create({
            onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => movesPanel(dx, dy, latest.current.expanded, atTop()),
            onPanResponderGrant: () => {
                from = latest.current.expanded ? 1 : 0;
                progress.stopAnimation();
            },
            onPanResponderMove: (_, gesture) => progress.setValue(progressAt(gesture)),
            onPanResponderRelease: (_, gesture) => release(gesture),
            onPanResponderTerminate: (_, gesture) => release(gesture),
            onPanResponderTerminationRequest: () => false,
        });
    };

    const headerResponder = useRef(createResponder(() => true)).current;
    const contentResponder = useRef(createResponder(() => contentAtTop.current !== false)).current;

    const top = progress.interpolate({ inputRange: [0, 1], outputRange: [`${MAP_SHARE * 100}%`, '0%'] });

    return (
        <View style={{ flex: 1 }} onLayout={(e) => (height.current = e.nativeEvent.layout.height)}>
            {/* Keeps its size while covered, so its camera doesn't shift */}
            <View style={{ height: `${MAP_SHARE * 100}%` }}>{background}</View>
            <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top }}>
                <View className="flex-1 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800">
                    <View {...headerResponder.panHandlers}>
                        <TouchableOpacity
                            onPress={() => onExpandedChange(!expanded)}
                            accessibilityRole="button"
                            accessibilityLabel={expanded ? 'Show the map' : 'Show the full list'}
                            className="items-center pt-2.5 pb-1"
                        >
                            <View className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
                        </TouchableOpacity>
                        {header}
                    </View>
                    <View style={{ flex: 1 }} {...contentResponder.panHandlers}>
                        {children}
                    </View>
                </View>
            </Animated.View>
        </View>
    );
};
