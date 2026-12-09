import { AppLanguage, VyboAudioInputDevice } from '../types/music';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isVoiceRecordingSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean(
    navigator.mediaDevices?.getUserMedia || getSpeechRecognitionCtor()
  );
}

export function canBrowserSpeechRecognitionSelectDevice(): boolean {
  // Standard Web Speech API SpeechRecognition does not accept a MediaStream or deviceId.
  return false;
}

export interface AudioInputEnumerationResult {
  supported: boolean;
  devices: VyboAudioInputDevice[];
  labelsAvailable: boolean;
}

export async function enumerateVyboAudioInputs(
  language: AppLanguage
): Promise<AudioInputEnumerationResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.enumerateDevices
  ) {
    return { supported: false, devices: [], labelsAvailable: false };
  }

  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const inputs = all.filter((d) => d.kind === 'audioinput');
    const labelsAvailable = inputs.some((d) => Boolean(d.label && d.label.trim()));

    const seenIds = new Set<string>();
    const normalized: VyboAudioInputDevice[] = [];
    let genericIdx = 1;

    for (const dev of inputs) {
      if (!dev.deviceId || dev.deviceId === 'default' || dev.deviceId === 'communications') {
        continue;
      }
      if (seenIds.has(dev.deviceId)) continue;
      seenIds.add(dev.deviceId);
      const rawLabel = dev.label?.trim();
      const label = rawLabel
        ? rawLabel
        : language === 'en'
          ? `Microphone ${genericIdx}`
          : `Micrófono ${genericIdx}`;
      genericIdx += 1;
      normalized.push({
        deviceId: dev.deviceId,
        label,
        groupId: dev.groupId || '',
        isDefault: false,
      });
    }

    return {
      supported: true,
      devices: normalized,
      labelsAvailable,
    };
  } catch {
    return { supported: false, devices: [], labelsAvailable: false };
  }
}

export async function unlockMicrophoneLabelsWithPermission(): Promise<{
  ok: boolean;
  errorCode?: 'MIC_PERMISSION_DENIED' | 'MIC_UNAVAILABLE';
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return { ok: false, errorCode: 'MIC_UNAVAILABLE' };
  }
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { ok: true };
  } catch (err) {
    const errName = err instanceof DOMException ? err.name : '';
    const denied =
      errName === 'NotAllowedError' ||
      errName === 'PermissionDeniedError' ||
      errName === 'SecurityError';
    return {
      ok: false,
      errorCode: denied ? 'MIC_PERMISSION_DENIED' : 'MIC_UNAVAILABLE',
    };
  } finally {
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
  }
}

export type MicrophonePermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'unknown';

export async function checkMicrophonePermissionState(): Promise<MicrophonePermissionState> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.permissions?.query
  ) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    if (
      status.state === 'granted' ||
      status.state === 'denied' ||
      status.state === 'prompt'
    ) {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function subscribeVyboAudioDeviceChanges(
  onChange: () => void
): () => void {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.addEventListener
  ) {
    return () => {};
  }
  const handler = () => onChange();
  navigator.mediaDevices.addEventListener('devicechange', handler);
  return () => {
    navigator.mediaDevices.removeEventListener('devicechange', handler);
  };
}

export interface ListeningSessionCallbacks {
  language: AppLanguage;
  serverTranscriptionAvailable: boolean;
  preferredDeviceId?: string;
  silenceTimeoutMs?: number;
  handsFreeMode?: boolean;
  onAmplitude: (rms01: number) => void;
  onSpeechStateChange?: (hearingSpeech: boolean) => void;
  onInterimText: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onNotice?: (message: string) => void;
  onError: (code: VyboVoiceErrorCode, message: string) => void;
}

export type VyboVoiceErrorCode =
  | 'MIC_PERMISSION_DENIED'
  | 'MIC_UNAVAILABLE'
  | 'NO_SPEECH_DETECTED'
  | 'TRANSCRIPTION_UNAVAILABLE'
  | 'TRANSCRIPTION_FAILED'
  | 'ABORTED';

export interface ActiveListeningController {
  stop: () => void;
  cancel: () => void;
}

function tx(lang: AppLanguage, es: string, en: string): string {
  return lang === 'en' ? en : es;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio clip.'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

export async function startVyboListening(
  callbacks: ListeningSessionCallbacks
): Promise<ActiveListeningController> {
  const {
    language,
    serverTranscriptionAvailable,
    preferredDeviceId = '',
    silenceTimeoutMs = 1500,
    handsFreeMode = false,
  } = callbacks;
  const effectiveSilenceMs = Math.max(
    1200,
    Math.min(2500, Math.round(silenceTimeoutMs || 1500))
  );
  const SpeechCtor = getSpeechRecognitionCtor();
  const wantsSpecificDevice = Boolean(
    preferredDeviceId &&
      preferredDeviceId !== 'default' &&
      preferredDeviceId !== 'communications'
  );

  if (!navigator.mediaDevices?.getUserMedia && !SpeechCtor) {
    callbacks.onError(
      'MIC_UNAVAILABLE',
      tx(
        language,
        'Tu navegador no permite capturar audio del micrófono.',
        'Microphone capture is not supported in this browser.'
      )
    );
    return { stop: () => {}, cancel: () => {} };
  }

  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let rafId = 0;
  let recognition: BrowserSpeechRecognition | null = null;
  let recorder: MediaRecorder | null = null;
  let recordedChunks: Blob[] = [];
  let finished = false;
  let cancelled = false;
  let latestSpeechText = '';
  let speechErroredFatal = false;
  let safetyTimer: number | null = null;
  let srEndDebounceTimer: number | null = null;
  let usingDedicatedDeviceRecorderOnly = false;
  let detectedSpeechAtMs = 0;
  let lastVoiceActivityMs = 0;
  let lastReportedSpeech = false;
  let autoEndTriggered = false;

  const setHearingSpeech = (active: boolean) => {
    if (lastReportedSpeech !== active) {
      lastReportedSpeech = active;
      callbacks.onSpeechStateChange?.(active);
    }
  };

  const cleanupHardware = () => {
    if (safetyTimer !== null) {
      window.clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (srEndDebounceTimer !== null) {
      window.clearTimeout(srEndDebounceTimer);
      srEndDebounceTimer = null;
    }
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    setHearingSpeech(false);
    callbacks.onAmplitude(0);
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.abort();
      } catch {
        // ignore
      }
      recognition = null;
    }
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      stream = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
      analyser = null;
    }
  };

  const transcribeRecordedBlob = async (): Promise<void> => {
    if (cancelled || finished) return;
    const chunks = recordedChunks;
    recordedChunks = [];
    if (chunks.length === 0) {
      finished = true;
      cleanupHardware();
      callbacks.onError(
        'NO_SPEECH_DETECTED',
        tx(
          language,
          'No capté voz clara. Intenta hablar más cerca del micrófono.',
          'I did not hear clear speech. Try speaking closer to the mic.'
        )
      );
      return;
    }

    if (!serverTranscriptionAvailable) {
      finished = true;
      cleanupHardware();
      callbacks.onError(
        'TRANSCRIPTION_UNAVAILABLE',
        tx(
          language,
          'El reconocimiento de voz no está disponible en este navegador y falta configurar la API de Gemini.',
          'Browser speech recognition is unavailable and server Gemini transcription is not configured.'
        )
      );
      return;
    }

    const mimeType = recorder?.mimeType || chunks[0]?.type || 'audio/webm';
    const blob = new Blob(chunks, { type: mimeType });
    if (blob.size < 600) {
      finished = true;
      cleanupHardware();
      callbacks.onError(
        'NO_SPEECH_DETECTED',
        tx(
          language,
          'La grabación fue muy corta. Inténtalo de nuevo.',
          'Recording was too short. Please try again.'
        )
      );
      return;
    }

    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/vybo/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ audioBase64, mimeType, language }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        transcript?: string;
        error?: string;
        message?: string;
      } | null;

      if (cancelled || finished) return;
      finished = true;
      cleanupHardware();

      if (!res.ok) {
        callbacks.onError(
          res.status === 503 ? 'TRANSCRIPTION_UNAVAILABLE' : 'TRANSCRIPTION_FAILED',
          data?.message ||
            tx(
              language,
              'No pude transcribir el audio.',
              'Could not transcribe audio.'
            )
        );
        return;
      }

      const transcript = (data?.transcript || '').trim();
      if (!transcript) {
        callbacks.onError(
          'NO_SPEECH_DETECTED',
          tx(
            language,
            'No logré escuchar palabras claras.',
            'I could not hear clear words.'
          )
        );
        return;
      }
      callbacks.onFinalTranscript(transcript);
    } catch {
      if (cancelled || finished) return;
      finished = true;
      cleanupHardware();
      callbacks.onError(
        'TRANSCRIPTION_FAILED',
        tx(
          language,
          'Error al enviar la voz para transcribir.',
          'Failed to transcribe voice input.'
        )
      );
    }
  };

  let acquiredSpecificDevice = false;

  // 1. Request explicit microphone permission & wire selected deviceId if configured
  if (navigator.mediaDevices?.getUserMedia) {
    try {
      if (wantsSpecificDevice) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: { exact: preferredDeviceId },
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          acquiredSpecificDevice = true;
        } catch (devErr) {
          const devErrName = devErr instanceof DOMException ? devErr.name : '';
          if (
            devErrName === 'NotFoundError' ||
            devErrName === 'OverconstrainedError'
          ) {
            // Selected device was disconnected or unavailable; fall back cleanly to system default
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
            callbacks.onNotice?.(
              tx(
                language,
                'El micrófono elegido no está conectado; usando el predeterminado del sistema.',
                'Selected microphone is unavailable; falling back to system default.'
              )
            );
          } else {
            throw devErr;
          }
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      const denied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError';
      callbacks.onError(
        denied ? 'MIC_PERMISSION_DENIED' : 'MIC_UNAVAILABLE',
        denied
          ? tx(
              language,
              'Permiso de micrófono denegado. Puedes escribir tu petición abajo o habilitar el micrófono.',
              'Microphone permission was denied. You can type your request below or enable the mic.'
            )
          : tx(
              language,
              'No se detectó ningún micrófono disponible.',
              'No usable microphone device was detected.'
            )
      );
      return { stop: () => {}, cancel: () => {} };
    }

    // Attach MediaRecorder when supported (required for dedicated device capture & Safari/Firefox fallback)
    try {
      if (typeof MediaRecorder !== 'undefined' && stream) {
        const mime = pickSupportedRecorderMime();
        recorder = mime
          ? new MediaRecorder(stream, { mimeType: mime })
          : new MediaRecorder(stream);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunks.push(ev.data);
          }
        };
        recorder.start(250);
      }
    } catch {
      recorder = null;
    }

    // When user explicitly selected a non-default device AND server transcription is ready,
    // use the dedicated MediaRecorder stream from that exact device rather than letting browser SpeechRecognition hijack the system default mic.
    if (acquiredSpecificDevice && recorder && serverTranscriptionAvailable) {
      usingDedicatedDeviceRecorderOnly = true;
    } else if (acquiredSpecificDevice && SpeechCtor && !serverTranscriptionAvailable) {
      callbacks.onNotice?.(
        tx(
          language,
          'El reconocimiento rápido del navegador usa el micrófono del sistema; la captura visual responde al elegido.',
          'Browser live dictation uses the system default mic; visual metering uses your selected device.'
        )
      );
    }

    // Real Web Audio API RMS metering (no fake levels)
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtxCtor && stream) {
        audioCtx = new AudioCtxCtor();
        const source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        const timeDomain = new Uint8Array(analyser.fftSize);
        const tickAmp = () => {
          if (finished || cancelled || !analyser) return;
          analyser.getByteTimeDomainData(timeDomain);
          let sumSq = 0;
          for (let i = 0; i < timeDomain.length; i++) {
            const centered = (timeDomain[i] - 128) / 128;
            sumSq += centered * centered;
          }
          const rms = Math.sqrt(sumSq / timeDomain.length);
          const scaled = Math.min(1, Math.max(0, (rms - 0.012) * 5.2));
          callbacks.onAmplitude(scaled);

          const now = performance.now();
          if (scaled > 0.08) {
            if (!detectedSpeechAtMs) detectedSpeechAtMs = now;
            lastVoiceActivityMs = now;
            setHearingSpeech(true);
            // Reset safety timeout while speaker is actively talking so long requests aren't clipped mid-sentence
            if (safetyTimer !== null) {
              window.clearTimeout(safetyTimer);
              safetyTimer = window.setTimeout(() => {
                if (!finished && !cancelled) stopNow();
              }, handsFreeMode ? 18_000 : 12_000);
            }
          } else {
            if (lastVoiceActivityMs > 0 && now - lastVoiceActivityMs > 550) {
              setHearingSpeech(false);
            }
            // Automatic silence end-of-utterance detection when capturing via selected device recorder
            if (
              usingDedicatedDeviceRecorderOnly &&
              !autoEndTriggered &&
              detectedSpeechAtMs > 0 &&
              now - detectedSpeechAtMs > 550 &&
              now - lastVoiceActivityMs > effectiveSilenceMs
            ) {
              autoEndTriggered = true;
              stopNow();
              return;
            }
          }

          rafId = window.requestAnimationFrame(tickAmp);
        };
        rafId = window.requestAnimationFrame(tickAmp);
      }
    } catch {
      // Non-fatal: voice input still works if Web Audio analyser cannot attach
    }
  }

  const finalizeSpeechTranscript = (transcript: string) => {
    const clean = transcript.trim();
    if (!clean || finished || cancelled) return;
    finished = true;
    cleanupHardware();
    callbacks.onFinalTranscript(clean);
  };

  // 2. Start live browser SpeechRecognition when appropriate (system default or when server transcription isn't available)
  if (SpeechCtor && !usingDedicatedDeviceRecorderOnly) {
    try {
      const sr = new SpeechCtor();
      recognition = sr;
      sr.continuous = Boolean(handsFreeMode);
      sr.interimResults = true;
      sr.maxAlternatives = 1;
      sr.lang = language === 'en' ? 'en-US' : 'es-ES';

      sr.onresult = (ev) => {
        if (finished || cancelled) return;
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < ev.results.length; i++) {
          const item = ev.results[i];
          if (item && item[0]?.transcript) {
            combined += (combined ? ' ' : '') + item[0].transcript.trim();
            if (item.isFinal) hasFinal = true;
          }
        }
        latestSpeechText = combined.replace(/\s+/g, ' ').trim();
        if (latestSpeechText) {
          setHearingSpeech(true);
          callbacks.onInterimText(latestSpeechText);
          if (srEndDebounceTimer !== null) {
            window.clearTimeout(srEndDebounceTimer);
          }
          // Wait configured pause sensitivity after speech before committing, unless in single-shot mode with final
          const waitMs = handsFreeMode
            ? hasFinal
              ? Math.max(700, Math.round(effectiveSilenceMs * 0.65))
              : effectiveSilenceMs
            : hasFinal
              ? 180
              : effectiveSilenceMs;
          if (!handsFreeMode && hasFinal) {
            finalizeSpeechTranscript(latestSpeechText);
          } else {
            srEndDebounceTimer = window.setTimeout(() => {
              if (!finished && !cancelled && latestSpeechText) {
                finalizeSpeechTranscript(latestSpeechText);
              }
            }, waitMs);
          }
        }
      };

      sr.onerror = (ev) => {
        if (finished || cancelled) return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          speechErroredFatal = true;
          finished = true;
          cleanupHardware();
          callbacks.onError(
            'MIC_PERMISSION_DENIED',
            tx(
              language,
              'Permiso de micrófono denegado. Puedes escribir tu petición abajo o habilitar el micrófono.',
              'Microphone permission was denied. You can type your request below or enable the mic.'
            )
          );
        } else if (ev.error === 'network') {
          speechErroredFatal = true;
        }
      };

      sr.onend = () => {
        if (finished || cancelled) return;
        if (latestSpeechText && !speechErroredFatal) {
          finalizeSpeechTranscript(latestSpeechText);
          return;
        }
        if (recorder && recorder.state !== 'inactive' && !handsFreeMode) {
          recorder.onstop = () => {
            void transcribeRecordedBlob();
          };
          recorder.stop();
        } else if (recordedChunks.length > 0 && !handsFreeMode) {
          void transcribeRecordedBlob();
        } else {
          finished = true;
          cleanupHardware();
          callbacks.onError(
            'NO_SPEECH_DETECTED',
            tx(
              language,
              'No detecté voz. Toca el micrófono e inténtalo de nuevo.',
              'No voice detected. Tap the mic and try again.'
            )
          );
        }
      };

      sr.start();
    } catch {
      recognition = null;
    }
  }

  const stopNow = () => {
    if (finished || cancelled) return;
    if (latestSpeechText) {
      finalizeSpeechTranscript(latestSpeechText);
      return;
    }
    if (recognition) {
      try {
        recognition.stop();
        return;
      } catch {
        // fall through to recorder stop
      }
    }
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => {
        void transcribeRecordedBlob();
      };
      recorder.stop();
      return;
    }
    if (recordedChunks.length > 0) {
      void transcribeRecordedBlob();
      return;
    }
    finished = true;
    cleanupHardware();
    callbacks.onError(
      'NO_SPEECH_DETECTED',
      tx(language, 'No se detectó audio.', 'No speech was captured.')
    );
  };

  // Max listening window safety timeout (longer in hands-free mode when idle so user can think naturally)
  safetyTimer = window.setTimeout(() => {
    if (!finished && !cancelled) {
      stopNow();
    }
  }, handsFreeMode ? 18_000 : 12_000);

  return {
    stop: stopNow,
    cancel: () => {
      cancelled = true;
      finished = true;
      cleanupHardware();
    },
  };
}

let activeTtsAudio: HTMLAudioElement | null = null;
let activeTtsUrl: string | null = null;
let activePulseTimer: number | null = null;

export function cancelVyboSpeech(): void {
  if (activePulseTimer !== null) {
    window.clearInterval(activePulseTimer);
    activePulseTimer = null;
  }
  if (activeTtsAudio) {
    try {
      activeTtsAudio.pause();
      activeTtsAudio.src = '';
    } catch {
      // ignore
    }
    activeTtsAudio = null;
  }
  if (activeTtsUrl) {
    URL.revokeObjectURL(activeTtsUrl);
    activeTtsUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export async function speakVyboReply(options: {
  text: string;
  language: AppLanguage;
  volume?: number;
  voiceName?: string;
  useGeminiTts?: boolean;
  onSpeakingChange?: (speaking: boolean, pulse: number) => void;
}): Promise<void> {
  const cleanText = options.text.trim();
  if (!cleanText) return;
  cancelVyboSpeech();

  const volume = Math.max(0.1, Math.min(1, options.volume ?? 0.9));
  const notify = options.onSpeakingChange;

  const stopPulse = () => {
    if (activePulseTimer !== null) {
      window.clearInterval(activePulseTimer);
      activePulseTimer = null;
    }
    notify?.(false, 0);
  };

  if (options.useGeminiTts) {
    try {
      const res = await fetch('/api/vybo/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          text: cleanText,
          voiceName: options.voiceName || 'Puck',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          audioBase64?: string;
          mimeType?: string;
        };
        if (data.ok && data.audioBase64) {
          const bin = atob(data.audioBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
          const url = URL.createObjectURL(blob);
          activeTtsUrl = url;
          const audio = new Audio(url);
          audio.volume = volume;
          activeTtsAudio = audio;

          await new Promise<void>((resolve) => {
            audio.onplay = () => {
              notify?.(true, 0.7);
              activePulseTimer = window.setInterval(() => {
                const wave = 0.55 + Math.abs(Math.sin(performance.now() * 0.012)) * 0.45;
                notify?.(true, wave);
              }, 70);
            };
            audio.onended = () => {
              stopPulse();
              cancelVyboSpeech();
              resolve();
            };
            audio.onerror = () => {
              stopPulse();
              cancelVyboSpeech();
              resolve();
            };
            void audio.play().catch(() => {
              stopPulse();
              cancelVyboSpeech();
              resolve();
            });
          });
          return;
        }
      }
    } catch {
      // Fall back smoothly to Web Speech API
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const utter = new SpeechSynthesisUtterance(cleanText);
      const targetPrefix = options.language === 'en' ? 'en' : 'es';
      const voices = window.speechSynthesis.getVoices();
      const matching = voices.find((v) =>
        v.lang.toLowerCase().startsWith(targetPrefix)
      );
      if (matching) utter.voice = matching;
      utter.lang = options.language === 'en' ? 'en-US' : 'es-ES';
      utter.volume = volume;
      utter.rate = 1.04;
      utter.pitch = 1.05;

      utter.onstart = () => {
        notify?.(true, 0.7);
        activePulseTimer = window.setInterval(() => {
          const wave = 0.52 + Math.abs(Math.sin(performance.now() * 0.011)) * 0.45;
          notify?.(true, wave);
        }, 70);
      };
      utter.onend = () => {
        stopPulse();
        resolve();
      };
      utter.onerror = () => {
        stopPulse();
        resolve();
      };
      window.speechSynthesis.speak(utter);
    } catch {
      stopPulse();
      resolve();
    }
  });
}
