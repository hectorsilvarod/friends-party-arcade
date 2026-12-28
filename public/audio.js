// 3-Tier Narrator Audio:
// Tier 1 ($0 default): Built-in Browser Web Speech API
// Tier 2 ($0 upgrade) & Tier 3 (ElevenLabs): Auto-detected generated MP3 clips in /audio/generated/

let audioManifest = {};
let muted = false;
let currentAudio = null;

async function sha1Short(text) {
  if (!window.crypto?.subtle) return "";
  const data = new TextEncoder().encode(String(text).trim());
  const buf = await window.crypto.subtle.digest("SHA-1", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 12);
}

export async function initAudio(provider = "auto") {
  if (provider === "off") {
    muted = true;
    return;
  }
  try {
    const res = await fetch("/api/audio-manifest");
    if (res.ok) audioManifest = await res.json();
  } catch {
    audioManifest = {};
  }
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (muted) stopSpeech();
  return muted;
}

export function stopSpeech() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export async function speak(text, provider = "auto") {
  if (muted || provider === "off" || !text) return;
  stopSpeech();

  // Check generated MP3 clips first (Edge TTS / Kokoro / ElevenLabs)
  if (provider === "auto" && Object.keys(audioManifest).length > 0) {
    const id = await sha1Short(text);
    if (id && audioManifest[id]) {
      try {
        currentAudio = new Audio(audioManifest[id]);
        await currentAudio.play();
        return;
      } catch {
        // Fall through to browser speech
      }
    }
  }

  // Tier 1: Built-in browser speech
  if (window.speechSynthesis) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.04;
      u.pitch = 1.0;
      window.speechSynthesis.speak(u);
    } catch {
      // silent fallback
    }
  }
}
