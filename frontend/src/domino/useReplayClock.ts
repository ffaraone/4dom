/**
 * The replay clock (F3): owns the time `t` on a timeline and whether it runs. A
 * requestAnimationFrame loop moves `t` while playing, but React state changes only when
 * the frame moves to another segment or position. Motion inside a segment (the countdown
 * bar, the tile flight) is left to CSS and Web Animations, so a replay does not re-render
 * the table on every frame.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { type Frame, type Segment, frameAt, retime, timeOf, totalTime } from "./playback";

export interface ReplayClock {
  frame: Frame;
  playing: boolean;
  /** bumps on every jump (seek, step, timing change), so running animations restart */
  version: number;
  /** current time in seconds; read it, don't render from it */
  now: () => number;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  /** pause and show `position` (0..N) */
  goTo: (position: number) => void;
  /** pause and move `delta` positions */
  step: (delta: number) => void;
}

export function useReplayClock(timeline: Segment[]): ReplayClock {
  const tRef = useRef(0);
  const tlRef = useRef(timeline);
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState<Frame>(() => frameAt(timeline, 0));
  const [version, setVersion] = useState(0);

  /** Push the frame at tRef to React: always on a jump, else only when it changed. */
  const publish = useCallback((jump: boolean) => {
    const f = frameAt(tlRef.current, tRef.current);
    if (jump) {
      setFrame(f);
      setVersion((v) => v + 1);
    } else {
      setFrame((prev) => (prev.index === f.index && prev.position === f.position ? prev : f));
    }
  }, []);

  // a new timeline (speed, durations, moves): stay at the same point of the same move
  useEffect(() => {
    if (tlRef.current === timeline) return;
    tRef.current = retime(tlRef.current, timeline, tRef.current);
    tlRef.current = timeline;
    publish(true);
  }, [timeline, publish]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const end = totalTime(tlRef.current);
      tRef.current = Math.min(end, tRef.current + (now - last) / 1000);
      last = now;
      publish(false);
      if (tRef.current >= end) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, publish]);

  const play = useCallback(() => {
    if (tRef.current >= totalTime(tlRef.current)) {
      tRef.current = 0;
      publish(true);
    }
    if (tlRef.current.length) setPlaying(true);
  }, [publish]);

  const pause = useCallback(() => setPlaying(false), []);

  const toggle = useCallback(() => {
    if (playing) pause();
    else play();
  }, [playing, play, pause]);

  const goTo = useCallback(
    (position: number) => {
      setPlaying(false);
      tRef.current = timeOf(tlRef.current, position);
      publish(true);
    },
    [publish],
  );

  const step = useCallback(
    (delta: number) => goTo(frameAt(tlRef.current, tRef.current).position + delta),
    [goTo],
  );

  const now = useCallback(() => tRef.current, []);

  return { frame, playing, version, now, play, pause, toggle, goTo, step };
}
