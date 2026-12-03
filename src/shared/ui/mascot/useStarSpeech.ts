import { useCallback, useEffect, useRef, useState } from "react";

/** The mascot's ambient speech bubble: greeting, weather, singing, being dragged. A newer line replaces an older one. */
export function useStarSpeech() {
  const [petSpeech, setPetSpeech] = useState<string | null>(null);
  const speechTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Show `text` for `durationMs`, or until dismissed when the duration is 0. */
  const speak = useCallback((text: string, durationMs = 4500) => {
    clearTimeout(speechTimer.current);
    setPetSpeech(text);
    if (durationMs > 0) {
      speechTimer.current = setTimeout(() => setPetSpeech(null), durationMs);
    }
  }, []);

  useEffect(() => () => clearTimeout(speechTimer.current), []);

  return { petSpeech, setPetSpeech, speak };
}
