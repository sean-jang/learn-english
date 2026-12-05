// Speech input and output through the browser's Web Speech API.
// Recording starts with the mic button and ends only when the user
// taps stop: Safari ends a recognition session on its own after a
// pause, so it is restarted and the text so far is kept.

const Recognition = window.SpeechRecognition
  || window.webkitSpeechRecognition;

export const canRecognize = Boolean(Recognition);

export class Recorder {
  constructor(onChange) {
    this.onChange = onChange;
    this.isRecording = false;
    this.finalText = '';
    this.interim = '';
    this.error = null;
    this.recognition = null;
  }

  get transcript() {
    return `${this.finalText} ${this.interim}`.replace(/\s+/g, ' ').trim();
  }

  start() {
    if (!canRecognize || this.isRecording) return;
    stopSpeaking();
    this.finalText = '';
    this.interim = '';
    this.error = null;
    this.isRecording = true;
    this.listen();
    this.onChange();
  }

  listen() {
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const text = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          this.finalText += ` ${text}`;
        } else {
          interim += text;
        }
      }
      this.interim = interim;
      this.onChange();
    };
    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      this.error = event.error === 'not-allowed'
        || event.error === 'service-not-allowed'
        ? '마이크·음성 인식 권한이 없습니다. 아래 입력란에서 키보드 마이크로 말해 보세요.'
        : `음성 인식 오류: ${event.error}`;
      this.isRecording = false;
      this.onChange();
    };
    recognition.onend = () => {
      // Keep words from a session that ended mid-phrase.
      if (this.interim) {
        this.finalText += ` ${this.interim}`;
        this.interim = '';
      }
      if (this.isRecording) {
        this.listen();
      } else {
        this.onChange();
      }
    };
    this.recognition = recognition;
    try {
      recognition.start();
    } catch (error) {
      this.error = `음성 인식을 시작하지 못했습니다: ${error.message}`;
      this.isRecording = false;
    }
  }

  /** Called only from the stop button (or when leaving the card). */
  stop() {
    this.isRecording = false;
    this.recognition?.stop();
    this.onChange();
  }
}

// --- reading the expected sentence aloud ---

const VOICE_NAMES = ['Ava', 'Zoe', 'Evan', 'Nathan', 'Joelle', 'Noelle',
  'Samantha', 'Alex'];
// Novelty voices on Apple platforms; never used for answers.
const NOVELTY = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph/;

function quality(voice) {
  if (/premium/i.test(voice.name)) return 0;
  if (/enhanced|enhancé|improved/i.test(voice.name)) return 1;
  return 2;
}

function rank(voice) {
  const index = VOICE_NAMES.findIndex((n) => voice.name.startsWith(n));
  return [quality(voice), index < 0 ? VOICE_NAMES.length : index];
}

/** Best installed North American voice, or null for the default. */
export function bestVoice() {
  if (!('speechSynthesis' in window)) return null;
  const candidates = speechSynthesis.getVoices().filter(
    (v) => v.lang.replace('_', '-') === 'en-US' && !NOVELTY.test(v.name));
  candidates.sort((a, b) => {
    const [qa, na] = rank(a);
    const [qb, nb] = rank(b);
    return qa - qb || na - nb;
  });
  return candidates[0] ?? null;
}

export function voiceDescription() {
  const voice = bestVoice();
  if (!voice) return '기본 음성';
  const label = ['Premium', 'Enhanced', '기본'][quality(voice)];
  return `${voice.name.replace(/\s*\(.*\)$/, '')} (${label})`;
}

export function hasNaturalVoice() {
  const voice = bestVoice();
  return voice !== null && quality(voice) < 2;
}

export function say(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = bestVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = 'en-US';
  utterance.rate = 1;
  utterance.pitch = 1;
  speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
