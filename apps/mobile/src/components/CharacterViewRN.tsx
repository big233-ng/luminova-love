import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { AnimationType } from '@luminova/types';

/** A tiny cute character that mirrors real actions using only RN Animated. */
export function CharacterViewRN({
  name,
  animation = 'idle_breathe',
  color = '#FF4D67',
  online = false,
}: {
  name: string;
  animation?: AnimationType;
  color?: string;
  online?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const blush = useRef(new Animated.Value(0.18)).current;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;

    if (animation.includes('giggle') || animation === 'jump' || animation === 'dance') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(translateY, { toValue: -16, duration: 260, useNativeDriver: true }),
          Animated.timing(translateY, { toValue: 0, duration: 260, useNativeDriver: true }),
        ]),
      );
    } else if (animation.includes('heart') || animation === 'heartbeat_pulse') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.16, duration: 170, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 240, useNativeDriver: true }),
        ]),
      );
    } else if (animation.includes('typing') || animation.includes('wiggle')) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(rotate, { toValue: -6, duration: 170, useNativeDriver: true }),
          Animated.timing(rotate, { toValue: 6, duration: 170, useNativeDriver: true }),
        ]),
      );
    } else if (animation === 'spin') {
      loop = Animated.loop(Animated.timing(rotate, { toValue: 360, duration: 900, useNativeDriver: true }));
      rotate.setValue(0);
    } else {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.045, duration: 1800, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 1800, useNativeDriver: true }),
        ]),
      );
    }

    loop.start();
    Animated.timing(blush, {
      toValue: animation.includes('shy') ? 0.95 : 0.18,
      duration: 300,
      useNativeDriver: false,
    }).start();

    return () => loop?.stop();
  }, [animation, scale, translateY, rotate, blush]);

  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.body,
          {
            backgroundColor: color,
            transform: [{ scale }, { translateY }, { rotate: rotate.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] }) }],
          },
        ]}
      >
        <View style={styles.face}>
          <View style={styles.eyes}>
            <View style={styles.eye} />
            <View style={styles.eye} />
          </View>
          <Animated.View style={[styles.blushRow, { opacity: blush }]}>
            <View style={styles.blush} />
            <View style={styles.blush} />
          </Animated.View>
          <View style={styles.mouth} />
        </View>
      </Animated.View>
      <Text style={styles.name}>
        {name} {online ? '●' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', marginHorizontal: 12 },
  body: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  face: { width: 74, height: 64, borderRadius: 38, backgroundColor: '#FFD9BE', alignItems: 'center' },
  eyes: { flexDirection: 'row', gap: 20, marginTop: 20 },
  eye: { width: 8, height: 11, borderRadius: 4, backgroundColor: '#2B1B2E' },
  blushRow: { flexDirection: 'row', gap: 26, marginTop: 6 },
  blush: { width: 14, height: 6, borderRadius: 3, backgroundColor: '#FF6B8A' },
  mouth: { width: 16, height: 6, borderRadius: 3, backgroundColor: '#B04060', marginTop: 5 },
  name: { color: '#FFF6FA', marginTop: 8, fontSize: 13, fontWeight: '600' },
});
