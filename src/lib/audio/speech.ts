import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Locale } from '../i18n/translate'

type Voice = Pick<SpeechSynthesisVoice, 'lang' | 'localService' | 'default'>

/**
 * Best installed voice for a language. On-device voices come first, because
 * network voices (e.g. Chrome's "Google" voices) send the text to a server.
 * Returns undefined rather than reading German with an English voice.
 */
export function pickVoice<V extends Voice>(voices: readonly V[], locale: Locale): V | undefined {
  const matching = voices.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === locale)
  const score = (v: V) => (v.localService ? 2 : 0) + (v.default ? 1 : 0)
  return matching.sort((a, b) => score(b) - score(a))[0]
}

/**
 * Native text-to-speech in the Android app. Android's WebView has no
 * `speechSynthesis`, so the app speaks through the
 * `@capacitor-community/text-to-speech` plugin instead. Registered by name, so
 * the web build does not depend on the package.
 */
interface NativeTts {
  speak(options: { text: string; lang: string; rate?: number }): Promise<void>
  stop(): Promise<void>
}

const NATIVE_TTS = 'TextToSpeech'
const nativeTts = registerPlugin<NativeTts>(NATIVE_TTS)

/** Full language tags for the native engine, which wants a region. */
const NATIVE_LANG: Record<Locale, string> = { de: 'de-DE', en: 'en-US' }

const hasNativeTts = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(NATIVE_TTS)

const hasWebSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window

/** Spoken announcements: native in the Android app, the browser's speech synthesis on the web. */
export class Announcer {
  private voices: SpeechSynthesisVoice[] = []
  private unlocked = false
  private readonly native = hasNativeTts()

  constructor() {
    if (this.native || !hasWebSpeech()) return
    this.loadVoices()
    // Most browsers load voices asynchronously.
    speechSynthesis.addEventListener('voiceschanged', this.loadVoices)
  }

  static get supported() {
    return hasNativeTts() || hasWebSpeech()
  }

  /** iOS only speaks after speech was started from a user gesture once. */
  unlock() {
    if (this.native || !hasWebSpeech() || this.unlocked) return
    speechSynthesis.speak(new SpeechSynthesisUtterance(''))
    this.unlocked = true
  }

  /** Speaks `text`, replacing anything still being said. Returns false without a voice. */
  speak(text: string, locale: Locale): boolean {
    if (this.native) {
      // Flushes whatever is still being said, like cancel() on the web.
      nativeTts.speak({ text, lang: NATIVE_LANG[locale] }).catch((error: unknown) => {
        console.warn('Text-to-speech failed', error)
      })
      return true
    }
    if (!hasWebSpeech()) return false
    const voice = pickVoice(this.voices, locale)
    if (!voice) return false
    speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    speechSynthesis.speak(utterance)
    return true
  }

  cancel() {
    if (this.native) void nativeTts.stop().catch(() => {})
    else if (hasWebSpeech()) speechSynthesis.cancel()
  }

  destroy() {
    this.cancel()
    if (!this.native && hasWebSpeech()) {
      speechSynthesis.removeEventListener('voiceschanged', this.loadVoices)
    }
  }

  private loadVoices = () => {
    this.voices = speechSynthesis.getVoices()
  }
}
