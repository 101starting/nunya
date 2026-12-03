"use client";

/**
 * Ambient background sound: a slow, airy pad synthesised in the browser (no audio file).
 * On by default: it tries to play as soon as the page loads. Where the browser refuses audio before a
 * user gesture (most do for first-time visitors), it fades in on the first click, tap or key press instead.
 * The toggle remembers the visitor's choice; it pauses while the tab is hidden.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const KEY = "nunya:sound";
const LEVEL = 1.15;

interface Engine {
  /** Resolves true if audio is actually running (false = the browser is still waiting for a gesture). */
  start(): Promise<boolean>;
  stop(): void;
}

function impulse(ctx: AudioContext, seconds: number, decay: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function buildEngine(ctx: AudioContext): Engine {
  const master = ctx.createGain();
  master.gain.value = 0;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -18;
  limiter.ratio.value = 4;
  master.connect(limiter).connect(ctx.destination);

  // a long, dark reverb tail does most of the "space"
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx, 7, 2.4);
  const wet = ctx.createGain();
  wet.gain.value = 0.9;
  const dry = ctx.createGain();
  dry.gain.value = 0.3;
  const bus = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 850;
  tone.Q.value = 0.3;
  bus.connect(tone);
  tone.connect(dry).connect(master);
  tone.connect(reverb).connect(wet).connect(master);

  const lfo = (hz: number, depth: number, target: AudioParam) => {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
  };
  lfo(0.011, 380, tone.frequency); // the filter breathes over ~90 seconds

  // D minor 9, spread over three octaves; each voice swells and drifts on its own slow cycle
  const CHORD = [73.42, 110.0, 146.83, 174.61, 220.0, 261.63, 329.63];
  CHORD.forEach((f, i) => {
    const level = 0.07 / (1 + i * 0.35);
    const voice = ctx.createGain();
    voice.gain.value = level * 0.55;
    const pan = ctx.createStereoPanner();
    pan.pan.value = ((i % 2 ? 1 : -1) * (0.15 + i * 0.09)) % 1;
    voice.connect(pan).connect(bus);
    for (const [type, cents] of [["sine", -5], ["triangle", 6]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = cents + (i - 3) * 0.7;
      const g = ctx.createGain();
      g.gain.value = type === "sine" ? 1 : 0.35;
      o.connect(g).connect(voice);
      o.start();
    }
    lfo(0.017 + i * 0.0061, level * 0.45, voice.gain);
    lfo(0.008 + i * 0.003, 0.25, pan.pan);
  });

  // a barely-there sub and a thread of air
  const sub = ctx.createOscillator();
  sub.frequency.value = 36.71;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.05;
  sub.connect(subGain).connect(master);
  sub.start();
  const noise = ctx.createBufferSource();
  const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  noise.buffer = nb;
  noise.loop = true;
  const air = ctx.createBiquadFilter();
  air.type = "bandpass";
  air.frequency.value = 2600;
  air.Q.value = 0.6;
  const airGain = ctx.createGain();
  airGain.gain.value = 0.004;
  noise.connect(air).connect(airGain).connect(reverb);
  lfo(0.021, 0.003, airGain.gain);
  noise.start();

  // distant glints: a soft high note every few seconds, straight into the reverb
  const GLINTS = [587.33, 659.25, 880.0, 1046.5, 1174.66, 1318.51];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const glint = () => {
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = GLINTS[Math.floor(Math.random() * GLINTS.length)];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.014 + Math.random() * 0.01, now + 2.5);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 9);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.random() * 1.6 - 0.8;
    o.connect(g).connect(p).connect(reverb);
    o.start(now);
    o.stop(now + 9.5);
    timer = setTimeout(glint, 5000 + Math.random() * 8000);
  };

  return {
    start() {
      // resume() can stay pending forever when autoplay is blocked, so don't wait on it for long
      const resumed = ctx.resume().then(() => true, () => false);
      const giveUp = new Promise<boolean>((r) => setTimeout(() => r(false), 400));
      return Promise.race([resumed, giveUp]).then(() => {
        if (ctx.state !== "running") return false;
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(LEVEL, now + 4);
        if (!timer) timer = setTimeout(glint, 3500);
        return true;
      });
    },
    stop() {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.9);
      if (timer) clearTimeout(timer);
      timer = null;
      setTimeout(() => {
        if (master.gain.value < 0.01) ctx.suspend();
      }, 1100);
    },
  };
}

interface AmbientState {
  /** The visitor wants sound. */
  on: boolean;
  /** Sound is actually playing. */
  playing: boolean;
  toggle: () => void;
}
const AmbientContext = createContext<AmbientState>({ on: false, playing: false, toggle: () => {} });
export const useAmbient = () => useContext(AmbientContext);

export function AmbientProvider({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const engine = useRef<Engine | null>(null);
  const wanted = useRef(false);

  const live = useRef(false);
  const play = useCallback(async () => {
    try {
      if (!engine.current) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        engine.current = buildEngine(new AC());
      }
      const ok = await engine.current.start();
      if (!wanted.current) return engine.current.stop(); // muted while we were starting
      live.current = ok;
      setPlaying(ok);
    } catch {
      live.current = false;
      setPlaying(false);
    }
  }, []);
  const pause = useCallback(() => {
    engine.current?.stop();
    live.current = false;
    setPlaying(false);
  }, []);

  // default is on: try right away, and if the browser wants a gesture first, start on the earliest one
  useEffect(() => {
    let pref = "on";
    try {
      pref = localStorage.getItem(KEY) ?? "on";
    } catch {}
    wanted.current = pref !== "off";
    setOn(wanted.current);
    if (wanted.current) play();
    const first = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest?.("[data-sound-toggle]")) return; // the toggle handles itself
      if (wanted.current && !live.current) play();
    };
    const GESTURES = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;
    for (const g of GESTURES) window.addEventListener(g, first, { passive: true });
    const vis = () => {
      if (!engine.current) return;
      if (document.hidden) engine.current.stop();
      else if (wanted.current) play();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      for (const g of GESTURES) window.removeEventListener(g, first);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [play]);

  const toggle = useCallback(() => {
    // if it's playing, turn it off; otherwise turn it on (the click is the gesture the browser needs)
    const next = !playing;
    wanted.current = next;
    setOn(next);
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {}
    if (next) play();
    else pause();
  }, [playing, play, pause]);

  return <AmbientContext.Provider value={{ on, playing, toggle }}>{children}</AmbientContext.Provider>;
}

/** Round nav button: animated bars while sound plays, flat bars when it's off. */
export function SoundToggle({ className = "inline-flex" }: { className?: string }) {
  const { on, playing, toggle } = useAmbient();
  const label = playing ? "Turn sound off" : "Turn sound on";
  return (
    <button
      type="button"
      data-sound-toggle
      onClick={toggle}
      aria-pressed={playing}
      aria-label={label}
      title={playing ? "Sound on" : on ? "Sound on. Your browser starts it on your first click." : "Sound off"}
      className={`h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${playing ? "border-lime/40 text-lime" : "border-line text-fog hover:border-line-strong hover:text-bone"} ${className}`}
    >
      <span className="flex h-3.5 items-end gap-[2.5px]" aria-hidden>
        {[0.55, 1, 0.7, 0.4].map((h, i) => (
          <span key={i} className={`w-[2.5px] rounded-full bg-current ${playing ? "eq-bar" : ""}`} style={{ height: playing ? "100%" : `${on ? h * 55 : 18}%`, animationDelay: `${i * -0.37}s`, opacity: playing || on ? 1 : 0.6 }} />
        ))}
      </span>
    </button>
  );
}
