/**
 * Thin wrapper around the browser's Web Speech API (window.speechSynthesis).
 * Speaks Tin Thimble's audio prompts aloud with volume control and fails safely if unsupported.
 */
export function speakCalmly(
  text: string,
  enabled: boolean,
  volume = 0.85,
): void {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.pitch = 1.02;
    utterance.volume = Math.max(0.1, Math.min(1, volume));
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speech synthesis errors in restricted environments
  }
}

export function stopSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
