import { ref } from 'vue';

export const voices = ref<SpeechSynthesisVoice[]>([]);

function getSynth(): SpeechSynthesis | null {
   return ((typeof window !== 'undefined') && ('speechSynthesis' in window)) ? window.speechSynthesis : null;
}

export const isSpeechSupported = getSynth() !== null;

const VOICE_POLL_MS = 250;
const VOICE_POLL_LIMIT = 20;

/**
 * Loads the voice list. Browsers fill it late: Chrome fires `voiceschanged`,
 * iOS Safari often fires nothing, so this also polls for a few seconds.
 */
export function initVoices(): void {
   const synth = getSynth();
   if (!synth) {
      return;
   }
   const load = () => {
      const list = synth.getVoices();
      if (list.length) {
         voices.value = [...list].sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
      }
      return list.length > 0;
   };
   synth.addEventListener?.('voiceschanged', load);
   let tries = 0;
   const timer = setInterval(() => {
      tries++;
      if (load() || (tries >= VOICE_POLL_LIMIT)) {
         clearInterval(timer);
      }
   }, VOICE_POLL_MS);
   load();
}

/**
 * Says `text` at once, cutting off anything still being said. Call it only
 * inside a tap handler: iOS Safari stays silent unless the first speech
 * comes from a user gesture.
 */
export function speak(text: string, voiceURI: string | null, rate: number): void {
   const synth = getSynth();
   const words = text.trim();
   if (!synth || !words) {
      return;
   }
   if (synth.speaking || synth.pending) {
      synth.cancel();
   }
   const utterance = new SpeechSynthesisUtterance(words);
   const voice = voices.value.find((item) => item.voiceURI === voiceURI);
   if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
   }
   utterance.rate = rate;
   // A paused engine (iOS after the app was in the background) queues speech forever.
   synth.resume();
   synth.speak(utterance);
}
