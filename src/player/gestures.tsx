import { useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import {
  GestureDetector, useCompetingGestures, useExclusiveGestures, useLongPressGesture, usePanGesture,
  usePinchGesture, useSimultaneousGestures, useTapGesture,
} from 'react-native-gesture-handler';

import { clamp } from '../lib/format';
import type { Prefs } from '../lib/store';
import { readBrightness, readVolume, writeBrightness, writeVolume } from './system';

export type Zoom = { scale: number; x: number; y: number };
export type Feedback =
  | { kind: 'seek'; time: number; delta: number }
  | { kind: 'volume' | 'brightness'; value: number }
  | { kind: 'text'; text: string }
  | null;

type Props = {
  prefs: Prefs;
  locked: boolean;
  zoom: Zoom;
  setZoom: (zoom: Zoom) => void;
  getTime: () => number;
  getDuration: () => number;
  isPlaying: () => boolean;
  seek: (time: number) => void;
  setScrubbing: (on: boolean) => void;
  skip: (seconds: number) => void;
  togglePlay: () => void;
  toggleControls: () => void;
  setBoost: (rate: number | null) => void;
  getPlayerVolume: () => number;
  setPlayerVolume: (value: number) => void;
  onBrightness: (value: number) => void;
  show: (feedback: Feedback, hideAfter?: number) => void;
};

// Swipes that start this close to the edge belong to the system.
const EDGE = 32;

type Drag = {
  mode: 'undecided' | 'seek' | 'volume' | 'brightness' | 'move' | 'ignored';
  startX: number;
  startY: number;
  base: number;
  ready: boolean;
};

export function GestureLayer(props: Props) {
  const { prefs, locked } = props;
  const size = useRef({ width: 1, height: 1 });
  const drag = useRef<Drag>({ mode: 'ignored', startX: 0, startY: 0, base: 0, ready: false });
  const pinchStart = useRef(1);
  const doubleSeek = useRef({ total: 0, at: 0 });
  const dragId = useRef(0);

  const endDrag = () => {
    const { mode } = drag.current;
    dragId.current++;
    drag.current.mode = 'ignored';
    if (mode === 'seek') props.setScrubbing(false);
    if (mode === 'seek' || mode === 'volume' || mode === 'brightness') props.show(null, 600);
  };

  const pan = usePanGesture({
    runOnJS: true,
    enabled: !locked,
    minDistance: 12,
    maxPointers: 2,
    onActivate: (e) => {
      const { width, height } = size.current;
      const x = e.x - e.translationX;
      const y = e.y - e.translationY;
      const atEdge = x < EDGE || x > width - EDGE || y < EDGE || y > height - EDGE;
      dragId.current++;
      drag.current = { mode: atEdge ? 'ignored' : 'undecided', startX: e.translationX, startY: e.translationY, base: 0, ready: false };
    },
    onUpdate: (e) => {
      const d = drag.current;
      if (e.numberOfPointers > 1) {
        // A second finger ends any one-finger swipe cleanly.
        if (d.mode !== 'move') endDrag();
        if (prefs.panGesture && props.zoom.scale > 1) {
          d.mode = 'move';
          props.setZoom({ ...props.zoom, x: props.zoom.x + e.changeX, y: props.zoom.y + e.changeY });
        }
        return;
      }
      if (d.mode === 'ignored' || d.mode === 'move') return;

      if (d.mode === 'undecided') {
        // The first update can report no movement at all, which would read as a vertical swipe.
        if (Math.max(Math.abs(e.translationX), Math.abs(e.translationY)) < 4) return;
        const horizontal = Math.abs(e.translationX) > Math.abs(e.translationY);
        const left = e.x < size.current.width / 2;
        if (horizontal) {
          if (!prefs.seekGesture || props.getDuration() <= 0) return void (d.mode = 'ignored');
          d.mode = 'seek';
          d.base = props.getTime();
          d.ready = true;
          props.setScrubbing(true);
        } else {
          const mode = left ? 'brightness' : 'volume';
          if (!(left ? prefs.brightnessGesture : prefs.volumeGesture)) return void (d.mode = 'ignored');
          d.mode = mode;
          // Reading the current level is async; ignore movement until it arrives.
          const id = dragId.current;
          const current = left ? readBrightness() : readVolume().then((v) => v ?? props.getPlayerVolume());
          current.then((value) => {
            if (dragId.current !== id) return;
            d.base = value;
            d.ready = true;
          });
        }
        d.startX = e.translationX;
        d.startY = e.translationY;
      }
      if (!d.ready) return;

      const ratio = PixelRatio.get();
      if (d.mode === 'seek') {
        const duration = props.getDuration();
        const time = clamp(d.base + (e.translationX - d.startX) * ratio * prefs.seekSensitivity * 0.1, 0, duration);
        props.seek(time);
        props.show({ kind: 'seek', time, delta: time - d.base });
        return;
      }
      const sensitivity = d.mode === 'volume' ? prefs.volumeSensitivity : prefs.brightnessSensitivity;
      const value = clamp(d.base + ((d.startY - e.translationY) * ratio * sensitivity) / 1000, 0, 1);
      if (d.mode === 'volume') {
        if (!writeVolume(value)) props.setPlayerVolume(value);
      } else {
        writeBrightness(value);
        props.onBrightness(value);
      }
      props.show({ kind: d.mode as 'volume' | 'brightness', value });
    },
    onFinalize: endDrag,
  });

  const pinch = usePinchGesture({
    runOnJS: true,
    enabled: !locked && prefs.zoomGesture,
    onActivate: () => {
      pinchStart.current = props.zoom.scale;
    },
    onUpdate: (e) => {
      const scale = clamp(pinchStart.current * e.scale, 0.25, 4);
      endDrag();
      props.setZoom(scale <= 1 ? { scale, x: 0, y: 0 } : { ...props.zoom, scale });
      props.show({ kind: 'text', text: `${Math.round(scale * 100)}%` }, 800);
    },
  });

  const singleTap = useTapGesture({ runOnJS: true, onActivate: () => props.toggleControls() });

  const doubleTap = useTapGesture({
    runOnJS: true,
    numberOfTaps: 2,
    enabled: !locked && prefs.doubleTap !== 'none',
    onActivate: (e) => {
      const position = e.x / size.current.width;
      let action: 'back' | 'forward' | 'toggle' = 'toggle';
      if (prefs.doubleTap === 'seek') action = position < 0.5 ? 'back' : 'forward';
      if (prefs.doubleTap === 'both') action = position < 0.35 ? 'back' : position > 0.65 ? 'forward' : 'toggle';
      if (action === 'toggle') return props.togglePlay();

      const step = action === 'back' ? -prefs.seekIncrement : prefs.seekIncrement;
      const state = doubleSeek.current;
      const sameDirection = Date.now() - state.at < 750 && Math.sign(state.total) === Math.sign(step);
      doubleSeek.current = { total: (sameDirection ? state.total : 0) + step, at: Date.now() };
      props.skip(step);
      const { total } = doubleSeek.current;
      props.show({ kind: 'text', text: `${total > 0 ? '+' : ''}${total} s` }, 750);
    },
  });

  const boosting = useRef(false);
  const longPress = useLongPressGesture({
    runOnJS: true,
    minDuration: 500,
    enabled: !locked && prefs.holdToSpeed,
    onActivate: () => {
      if (!props.isPlaying()) return;
      boosting.current = true;
      props.setBoost(prefs.longPressSpeed);
      props.show({ kind: 'text', text: `${prefs.longPressSpeed}× speed` });
    },
    onFinalize: () => {
      if (!boosting.current) return;
      boosting.current = false;
      props.setBoost(null);
      props.show(null);
    },
  });

  const taps = useExclusiveGestures(doubleTap, singleTap);
  const single = useCompetingGestures(pan, longPress, taps);
  const gesture = useSimultaneousGestures(pinch, single);

  return (
    <GestureDetector gesture={gesture}>
      <View style={StyleSheet.absoluteFill} collapsable={false} onLayout={(e) => (size.current = e.nativeEvent.layout)} />
    </GestureDetector>
  );
}
