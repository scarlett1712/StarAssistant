import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { DATA_SYNC_EVENT } from "@/shared/client/cacheSync";
import { isWithinQuietHours, type UserSettingsData } from "@/shared/domain/settings";
import { getCelebrateLine, getSingLine, playStarChime, type PetMood } from "./starPersonalities";
import {
  clampToViewport,
  initialPosition,
  isMobileViewport,
  isNightHour,
  nextRoamPosition,
  starSizeFor,
  type Point,
} from "./starGeometry";

/** The mascot walks to a new spot this often. */
const ROAM_INTERVAL_MS = 9500;
/** How long a walk takes, and so how long before it settles into idle, singing or sleep. */
const WALK_DURATION_MS = 2200;
/** The chance that the mascot sings after a walk. */
const SING_CHANCE = 0.32;
/** How long the celebration after a finished task, water log or diary photo lasts. */
const CELEBRATE_MS = 3200;

/** True while an editable field has focus or a dialog is open, when a character moving across the page would get in the way. */
function isTypingOrDialogOpen(): boolean {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;
  const typing =
    active instanceof HTMLElement && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  return typing || document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

interface Options {
  settings: UserSettingsData;
  /** A notification is showing: the mascot stays put in the middle of the screen. */
  isAlerting: boolean;
  speak: (text: string, durationMs?: number) => void;
}

/** What `useStarRoam` returns for the component to use. */
export interface StarRoam {
  position: Point;
  setPosition: Dispatch<SetStateAction<Point>>;
  isMounted: boolean;
  isMobile: boolean;
  starSize: number;
  mood: PetMood;
  setMood: Dispatch<SetStateAction<PetMood>>;
  facing: "left" | "right";
  /** The current drag, shared with the pointer handlers. pointerId is -1 when nobody is dragging. */
  pointerRef: RefObject<{ pointerId: number; offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean }>;
  /** Keep a dragged position on screen. */
  clamp: (x: number, y: number) => Point;
  /** Latest settings, for effects that must not restart when settings change. */
  settingsRef: RefObject<UserSettingsData>;
}

/**
 * Where the mascot is and what it is doing: its position and size for this viewport, wandering around on its own,
 * singing, sleeping at night, and celebrating when the user finishes something.
 */
export function useStarRoam({ settings, isAlerting, speak }: Options): StarRoam {
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [position, setPosition] = useState<Point>({ x: 0, y: 0 });
  const [isMounted, setIsMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mood, setMood] = useState<PetMood>("idle");
  const [facing, setFacing] = useState<"left" | "right">("left");
  const pointerRef = useRef({ pointerId: -1, offsetX: 0, offsetY: 0, startX: 0, startY: 0, moved: false });
  const starSize = starSizeFor(isMobile);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only values (mount flag, viewport size) cannot be read during server rendering
    setIsMounted(true);
    const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
    const mobile = isMobileViewport(window.innerWidth);
    setIsMobile(mobile);
    setPosition(initialPosition(viewport(), mobile));

    function onResize() {
      const mob = isMobileViewport(window.innerWidth);
      setIsMobile(mob);
      setPosition((prev) => clampToViewport(prev, viewport(), mob));
    }

    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Autonomous roaming, singing/dancing, and sleepy night state
  useEffect(() => {
    if (!isMounted || isAlerting) return;
    if (!settings.starRoamEnabled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- set the resting mood when roaming is switched off
      setMood(isNightHour(new Date().getHours()) ? "sleepy" : "idle");
      return;
    }

    // Someone who asked their system for reduced motion should not have a character wandering over the page. It is
    // still there, and still reacts when touched.
    const reduceMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setMood("idle");
      return;
    }

    let walkStopTimer: ReturnType<typeof setTimeout>;
    const interval = setInterval(() => {
      if (pointerRef.current.pointerId !== -1) return;
      // Do not move while the user is typing or a dialog is open: it would drift over what they are working on.
      if (isTypingOrDialogOpen()) return;
      const next = nextRoamPosition({ width: window.innerWidth, height: window.innerHeight }, isMobile, Math.random(), Math.random());

      setPosition((prev) => {
        setFacing(next.x < prev.x ? "left" : "right");
        return next;
      });
      setMood("walking");

      walkStopTimer = setTimeout(() => {
        if (pointerRef.current.pointerId !== -1) return;
        const roll = Math.random();
        if (isNightHour(new Date().getHours())) {
          setMood("sleepy");
        } else if (roll < SING_CHANCE) {
          setMood("singing");
          speak(getSingLine(settings.starPersonality), 3800);
        } else {
          setMood("idle");
        }
      }, WALK_DURATION_MS);
    }, ROAM_INTERVAL_MS);

    return () => {
      clearInterval(interval);
      clearTimeout(walkStopTimer);
    };
  }, [isMounted, isMobile, starSize, isAlerting, settings.starRoamEnabled, settings.starPersonality, speak]);

  // Celebrate when user completes a task, logs water, or saves a diary photo
  useEffect(() => {
    const onSync = (ev: Event) => {
      const domain = (ev as CustomEvent<{ domain?: string }>).detail?.domain;
      if (domain === "tasks" || domain === "water" || domain === "diary") {
        setMood("celebrating");
        speak(getCelebrateLine(settings.starPersonality), 3600);
        if (settings.starSoundEnabled && !isWithinQuietHours(settings)) playStarChime();
        setTimeout(() => setMood((m) => (m === "celebrating" ? "idle" : m)), CELEBRATE_MS);
      }
    };
    window.addEventListener(DATA_SYNC_EVENT, onSync);
    return () => window.removeEventListener(DATA_SYNC_EVENT, onSync);
  }, [settings, speak]);

  const clamp = (x: number, y: number) => clampToViewport({ x, y }, { width: window.innerWidth, height: window.innerHeight }, isMobile);

  return { position, setPosition, isMounted, isMobile, starSize, mood, setMood, facing, pointerRef, clamp, settingsRef };
}
