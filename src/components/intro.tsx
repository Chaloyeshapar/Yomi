import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming,
  type SharedValue,
} from 'react-native-reanimated';

/** Length of the animation before it fades out, in milliseconds. */
const PLAY = 2800;
const LEAVE = 500;

const VIOLET = '#7C5CFF';
const CYAN = '#2DD4FF';
const PINK = '#FF4D8D';

// Everything below is driven by one clock, `t` from 0 to 1, so the whole piece stays in step.
const span = (t: number, from: number, to: number, a: number, b: number) => {
  'worklet';
  return interpolate(t, [from, to], [a, b], 'clamp');
};

function Orb({ t, size, x, y, color, drift }: { t: SharedValue<number>; size: number; x: number; y: number; color: string; drift: number }) {
  const style = useAnimatedStyle(() => ({
    opacity: span(t.value, 0.05, 0.4, 0, 1),
    transform: [
      { translateX: Math.sin(t.value * Math.PI * 2 * drift) * size * 0.12 },
      { translateY: Math.cos(t.value * Math.PI * 2 * drift) * size * 0.12 },
      { scale: span(t.value, 0, 1, 0.8, 1.25) },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', width: size, height: size, left: x - size / 2, top: y - size / 2, borderRadius: size / 2,
          experimental_backgroundImage: `radial-gradient(circle, ${color}, rgba(0,0,0,0) 70%)` },
        style,
      ]}
    />
  );
}

function Ring({ t, size, start }: { t: SharedValue<number>; size: number; start: number }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [start, start + 0.06, start + 0.5], [0, 0.6, 0], 'clamp'),
    transform: [{ scale: span(t.value, start, start + 0.5, 0.5, 3.4) }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: '#fff' }, style]}
    />
  );
}

function Dot({ t, index, count, radius, color }: { t: SharedValue<number>; index: number; count: number; radius: number; color: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0.18, 0.3, 0.62, 0.75], [0, 1, 1, 0], 'clamp'),
    // The ring turns while it closes in on the logo.
    transform: [
      { rotate: `${(index / count) * 360 + t.value * 420}deg` },
      { translateY: -radius * span(t.value, 0.2, 0.75, 1.9, 1) },
      { scale: span(t.value, 0.6, 0.75, 1, 0.2) },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: color }, style]}
    />
  );
}

function Letter({ t, char, index, size }: { t: SharedValue<number>; char: string; index: number; size: number }) {
  const at = 0.46 + index * 0.05;
  const style = useAnimatedStyle(() => ({
    opacity: span(t.value, at, at + 0.12, 0, 1),
    transform: [{ translateY: span(t.value, at, at + 0.16, size * 0.7, 0) }, { scale: span(t.value, at, at + 0.16, 0.6, 1) }],
  }));
  return (
    <Animated.Text style={[{ color: '#fff', fontSize: size, fontWeight: '800', letterSpacing: size * 0.12, includeFontPadding: false }, style]}>
      {char}
    </Animated.Text>
  );
}

/**
 * The opening animation. It sits over the app, which loads underneath, then fades away.
 * Tap anywhere to skip. Size follows the shorter side so phones, tablets and landscape all fit.
 */
export function Intro({ onShown, onDone }: { onShown: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  const out = useSharedValue(0);
  const finished = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const unit = Math.min(width, height);
  const logo = Math.max(110, Math.min(200, unit * 0.3));
  const wordSize = logo * 0.34;
  const cx = width / 2;
  const cy = height * 0.43;

  const leave = (fast = false) => {
    if (finished.current) return;
    finished.current = true;
    clearTimeout(timer.current);
    const ms = fast ? 220 : LEAVE;
    out.value = withTiming(1, { duration: ms, easing: Easing.out(Easing.cubic) });
    setTimeout(onDone, ms + 30);
  };

  useEffect(() => {
    if (reduced) {
      onShown();
      onDone();
      return;
    }
    t.value = withTiming(1, { duration: PLAY, easing: Easing.linear });
    out.value = withDelay(PLAY, withTiming(1, { duration: LEAVE, easing: Easing.out(Easing.cubic) }));
    timer.current = setTimeout(() => {
      finished.current = true;
      onDone();
    }, PLAY + LEAVE + 30);
    return () => clearTimeout(timer.current);
  }, []);

  const root = useAnimatedStyle(() => ({ opacity: 1 - out.value, transform: [{ scale: 1 + out.value * 0.06 }] }));
  const dark = useAnimatedStyle(() => ({ opacity: span(t.value, 0, 0.18, 0, 1) }));
  const logoStyle = useAnimatedStyle(() => ({
    opacity: 1,
    transform: [
      // Starts at the size of the system splash so there is no jump, then springs up.
      { scale: interpolate(t.value, [0, 0.12, 0.3, 0.38, 0.5], [120 / logo, 120 / logo, 1.22, 0.96, 1], 'clamp') },
      { rotate: `${interpolate(t.value, [0.1, 0.34, 0.5], [-14, 6, 0], 'clamp')}deg` },
    ],
  }));
  const glow = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0.2, 0.4, 0.8, 1], [0, 0.9, 0.6, 0.75], 'clamp') * (0.85 + 0.15 * Math.sin(t.value * 40)),
    transform: [{ scale: span(t.value, 0.2, 1, 0.7, 1.35) }],
  }));
  const line = useAnimatedStyle(() => ({ width: span(t.value, 0.62, 0.85, 0, wordSize * 3.2), opacity: span(t.value, 0.62, 0.7, 0, 1) }));
  const tag = useAnimatedStyle(() => ({ opacity: span(t.value, 0.72, 0.92, 0, 0.75), transform: [{ translateY: span(t.value, 0.72, 0.92, 10, 0) }] }));
  const bar = useAnimatedStyle(() => ({ width: `${t.value * 100}%` }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#2B2F32' }, root]} onLayout={onShown}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => leave(true)} accessibilityLabel="Skip intro">
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#0A0B10' }, dark]} />

        <Orb t={t} size={unit * 1.1} x={width * 0.15} y={height * 0.2} color="rgba(124,92,255,0.55)" drift={1} />
        <Orb t={t} size={unit * 1.0} x={width * 0.9} y={height * 0.75} color="rgba(45,212,255,0.4)" drift={1.5} />
        <Orb t={t} size={unit * 0.8} x={width * 0.7} y={height * 0.12} color="rgba(255,77,141,0.35)" drift={2} />

        {/* Everything centred on the logo. */}
        <View pointerEvents="none" style={{ position: 'absolute', left: cx, top: cy, width: 0, height: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', width: logo * 2.2, height: logo * 2.2, borderRadius: logo * 1.1, experimental_backgroundImage: `radial-gradient(circle, rgba(124,92,255,0.7), rgba(45,212,255,0.15) 55%, rgba(0,0,0,0) 72%)` }, glow]} />
          <Ring t={t} size={logo * 1.2} start={0.22} />
          <Ring t={t} size={logo * 1.2} start={0.32} />
          <Ring t={t} size={logo * 1.2} start={0.42} />
          {Array.from({ length: 10 }, (_, i) => (
            <Dot key={i} t={t} index={i} count={10} radius={logo * 0.85} color={[VIOLET, CYAN, PINK][i % 3]} />
          ))}
          <Animated.View style={logoStyle}>
            <Image source={require('../../assets/images/splash-icon.png')} style={{ width: logo, height: logo }} contentFit="contain" />
          </Animated.View>
        </View>

        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: cy + logo * 0.78, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row' }}>
            {'YOMI'.split('').map((c, i) => <Letter key={i} t={t} char={c} index={i} size={wordSize} />)}
          </View>
          <Animated.View style={[{ height: 2, borderRadius: 1, marginTop: 10, backgroundColor: CYAN }, line]} />
          <Animated.Text style={[{ color: '#fff', fontSize: Math.max(12, wordSize * 0.4), marginTop: 12, letterSpacing: 1.5 }, tag]}>
            Watch anything. Anywhere.
          </Animated.Text>
        </View>

        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: '#ffffff14' }}>
          <Animated.View style={[{ height: 3, backgroundColor: VIOLET }, bar]} />
        </View>
      </Pressable>
    </Animated.View>
  );
}
