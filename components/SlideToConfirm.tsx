import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface SlideToConfirmProps {
  label: string;
  subtitle?: string;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  onConfirm: () => void;
}

const THUMB_SIZE = 52;
const TRACK_PADDING = 5;

export function SlideToConfirm({
  label,
  subtitle,
  disabled = false,
  loading = false,
  loadingText = "Confirming...",
  onConfirm,
}: SlideToConfirmProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const maxSlideRef = useRef(0);
  const triggeredRef = useRef(false);
  const disabledRef = useRef(disabled || loading);

  disabledRef.current = disabled || loading;

  const maxSlide = Math.max(0, trackWidth - THUMB_SIZE - TRACK_PADDING * 2);
  maxSlideRef.current = maxSlide;

  useEffect(() => {
    if (!loading) {
      triggeredRef.current = false;
      Animated.spring(translateX, {
        toValue: 0,
        useNativeDriver: false,
        bounciness: 6,
      }).start();
    }
  }, [loading, translateX]);

  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current && maxSlideRef.current > 0,
      onMoveShouldSetPanResponder: (_, gesture) =>
        !disabledRef.current && maxSlideRef.current > 0 && Math.abs(gesture.dx) > 4,
      onPanResponderGrant: () => {
        triggeredRef.current = false;
      },
      onPanResponderMove: (_, gesture) => {
        if (disabledRef.current || triggeredRef.current) return;
        const clamped = Math.max(0, Math.min(gesture.dx, maxSlideRef.current));
        translateX.setValue(clamped);
      },
      onPanResponderRelease: (_, gesture) => {
        if (disabledRef.current || triggeredRef.current) return;
        const threshold = maxSlideRef.current * 0.78;
        if (gesture.dx >= threshold && maxSlideRef.current > 0) {
          triggeredRef.current = true;
          Animated.timing(translateX, {
            toValue: maxSlideRef.current,
            duration: 140,
            useNativeDriver: false,
          }).start(() => {
            onConfirmRef.current();
          });
        } else {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: false,
            bounciness: 7,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        if (!triggeredRef.current) {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: false,
            bounciness: 7,
          }).start();
        }
      },
    })
  ).current;

  const handleLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  const progressWidth =
    maxSlide > 0
      ? translateX.interpolate({
          inputRange: [0, maxSlide],
          outputRange: [THUMB_SIZE + TRACK_PADDING * 2, trackWidth],
          extrapolate: "clamp",
        })
      : THUMB_SIZE + TRACK_PADDING * 2;

  const labelOpacity =
    maxSlide > 0
      ? translateX.interpolate({
          inputRange: [0, maxSlide * 0.55],
          outputRange: [1, 0],
          extrapolate: "clamp",
        })
      : 1;

  return (
    <View
      onLayout={handleLayout}
      style={[styles.track, disabled && styles.trackDisabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Slide right to confirm your booking"
    >
      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color="#FFFFFF" size="small" />
          <Text style={styles.loadingText}>{loadingText}</Text>
        </View>
      ) : (
        <>
          <Animated.View style={[styles.fill, { width: progressWidth }]} />

          <Animated.View style={[styles.labelWrap, { opacity: labelOpacity }]} pointerEvents="none">
            <Text style={styles.label} numberOfLines={1}>
              {label}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </Animated.View>

          <Animated.View
            {...panResponder.panHandlers}
            style={[
              styles.thumb,
              disabled && styles.thumbDisabled,
              { transform: [{ translateX }] },
            ]}
          >
            <Ionicons
              name={disabled ? "lock-closed-outline" : "chevron-forward"}
              size={22}
              color={disabled ? "#7D8B82" : "#14532D"}
            />
          </Animated.View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: THUMB_SIZE + TRACK_PADDING * 2,
    borderRadius: 20,
    backgroundColor: "#14532D",
    padding: TRACK_PADDING,
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    shadowColor: "#0F3D20",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 5,
  },
  trackDisabled: {
    backgroundColor: "#9AABA0",
    borderColor: "rgba(255,255,255,0.18)",
    shadowOpacity: 0.06,
    elevation: 1,
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 20,
    backgroundColor: "rgba(34, 197, 94, 0.28)",
  },
  labelWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: THUMB_SIZE + 8,
    paddingRight: 16,
  },
  label: {
    color: "#FFFFFF",
    fontSize: 15.5,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  subtitle: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 11.5,
    fontWeight: "500",
    marginTop: 1,
  },
  thumb: {
    position: "absolute",
    left: TRACK_PADDING,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4,
  },
  thumbDisabled: {
    backgroundColor: "rgba(255,255,255,0.7)",
  },
  loadingWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingText: {
    color: "#FFFFFF",
    fontSize: 15.5,
    fontWeight: "700",
  },
});
