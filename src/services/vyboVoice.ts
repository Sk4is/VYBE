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
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onnomatch: (() => void) | null;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

export type VyboVoiceState =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'processing'
  | 'unavailable'
  | 'error';

export type VyboVoiceErrorCode =
  | 'MIC_PERMISSION_DENIED'
  | 'MIC_POLICY_BLOCKED'
  | 'MIC_UNAVAILABLE'
  | 'NO_SPEECH_DETECTED'
  | 'TRANSCRIPTION_UNAVAILABLE'
  | 'TRANSCRIPTION_FAILED'
  | 'ABORTED';

export interface VoiceEnvironmentDiagnostics {
  isSecureContext: boolean;
  isStandalonePwa: boolean;
  isEmbeddedIframe: boolean;
  hasGetUserMedia: boolean;
  hasSpeechRecognition: boolean;
  hasMediaRecorder: boolean;
  microphonePolicyAllowed: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  blockingReason: 'insecure_context' | 'iframe_policy_blocked' | 'unsupported' | null;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function getVoiceEnvironmentDiagnostics(): VoiceEnvironmentDiagnostics {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSecureContext: false,
      isStandalonePwa: false,
      isEmbeddedIframe: false,
      hasGetUserMedia: false,
      hasSpeechRecognition: false,
      hasMediaRecorder: false,
      microphonePolicyAllowed: false,
      isAndroid: false,
      isMobile: false,
      blockingReason: 'unsupported',
    };
  }

  const ua = navigator.userAgent || '';
  const isAndroid = /android/i.test(ua);
  const isMobile =
    isAndroid ||
    /iphone|ipad|ipod|mobile|tablet/i.test(ua) ||
    Boolean(window.matchMedia?.('(pointer: coarse)').matches);

  const isSecureContext = Boolean(window.isSecureContext);
  const isStandalonePwa = Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
  );

  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }

  let microphonePolicyAllowed = true;
  try {
    const doc = document as unknown as {
      permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
      featurePolicy?: { allowsFeature?: (name: string) => boolean };
    };
    const checker = doc.permissionsPolicy?.allowsFeature
      ? doc.permissionsPolicy
      : doc.featurePolicy?.allowsFeature
        ? doc.featurePolicy
        : null;
    if (checker?.allowsFeature) {
      microphonePolicyAllowed = checker.allowsFeature('microphone') !== false;
    }
  } catch {
    microphonePolicyAllowed = true;
  }

  const hasGetUserMedia = Boolean(navigator.mediaDevices?.getUserMedia);
  const hasSpeechRecognition = Boolean(getSpeechRecognitionCtor());
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined';

  let blockingReason: VoiceEnvironmentDiagnostics['blockingReason'] = null;
  if (!isSecureContext) {
    blockingReason = 'insecure_context';
  } else if (!microphonePolicyAllowed) {
    blockingReason = 'iframe_policy_blocked';
  } else if (!hasGetUserMedia && !hasSpeechRecognition) {
    blockingReason = 'unsupported';
  }

  return {
    isSecureContext,
    isStandalonePwa,
    isEmbeddedIframe,
    hasGetUserMedia,
    hasSpeechRecognition,
    hasMediaRecorder,
    microphonePolicyAllowed,
    isAndroid,
    isMobile,
    blockingReason,
  };
}

export function isVoiceRecordingSupported(): boolean {
  const diag = getVoiceEnvironmentDiagnostics();
  return diag.hasGetUserMedia || diag.hasSpeechRecognition;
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
      if (
        !dev.deviceId ||
        dev.deviceId === 'default' ||
        dev.deviceId === 'communications'
      ) {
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
  errorCode?: 'MIC_PERMISSION_DENIED' | 'MIC_POLICY_BLOCKED' | 'MIC_UNAVAILABLE';
}> {
  const diag = getVoiceEnvironmentDiagnostics();
  if (diag.blockingReason === 'iframe_policy_blocked' || !diag.isSecureContext) {
    return { ok: false, errorCode: 'MIC_POLICY_BLOCKED' };
  }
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
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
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
  onStateChange?: (state: VyboVoiceState) => void;
  onAmplitude: (rms01: number) => void;
  onSpeechStateChange?: (hearingSpeech: boolean) => void;
  onInterimText: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onNotice?: (message: string) => void;
  onError: (code: VyboVoiceErrorCode, message: string) => void;
}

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

export function buildBlockedVoiceError(
  diag: VoiceEnvironmentDiagnostics,
  language: AppLanguage
): { code: VyboVoiceErrorCode; message: string; state: VyboVoiceState } | null {
  if (!diag.isSecureContext) {
    return {
      code: 'MIC_POLICY_BLOCKED',
      state: 'unavailable',
      message: tx(
        language,
        'El micrófono requiere una conexión segura (HTTPS). Puedes escribir tu petición abajo.',
        'Microphone access requires a secure HTTPS connection. You can type your request below.'
      ),
    };
  }
  if (!diag.microphonePolicyAllowed) {
    return {
      code: 'MIC_POLICY_BLOCKED',
      state: 'unavailable',
      message: diag.isEmbeddedIframe
        ? tx(
            language,
            'Esta vista integrada bloquea el permiso de micrófono. Abre VYBE en su propia pestaña o usa el texto.',
            'This embedded preview blocks microphone access. Open VYBE in its own tab or type below.'
          )
        : tx(
            language,
            'La política de permisos del navegador bloqueó el micrófono.',
            'Browser Permissions Policy blocked microphone access.'
          ),
    };
  }
  if (!diag.hasGetUserMedia && !diag.hasSpeechRecognition) {
    return {
      code: 'MIC_UNAVAILABLE',
      state: 'unavailable',
      message: tx(
        language,
        'Tu navegador no permite capturar audio del micrófono.',
        'Microphone capture is not supported in this browser.'
      ),
    };
  }
  return null;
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
  const diag = getVoiceEnvironmentDiagnostics();
  const SpeechCtor = getSpeechRecognitionCtor();
  const wantsSpecificDevice = Boolean(
    preferredDeviceId &&
      preferredDeviceId !== 'default' &&
      preferredDeviceId !== 'communications'
  );

  const envBlocked = buildBlockedVoiceError(diag, language);
  if (envBlocked) {
    callbacks.onStateChange?.(envBlocked.state);
    callbacks.onError(envBlocked.code, envBlocked.message);
    return { stop: () => {}, cancel: () => {} };
  }

  // If browser lacks Web Speech API AND server transcription is not available, fail honestly
  if (!SpeechCtor && !serverTranscriptionAvailable) {
    callbacks.onStateChange?.('unavailable');
    callbacks.onError(
      'TRANSCRIPTION_UNAVAILABLE',
      tx(
        language,
        'El reconocimiento de voz no está disponible en este navegador. Usa el cuadro de texto.',
        'Browser speech recognition is unavailable here. Use the text input below.'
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
  let safetyTimer: number | null = null;
  let srEndDebounceTimer: number | null = null;
  let srStartGuardTimer: number | null = null;
  let detectedSpeechAtMs = 0;
  let lastVoiceActivityMs = 0;
  let lastReportedSpeech = false;
  let autoEndTriggered = false;
  let activeMode: 'speech_recognition' | 'recorder' = 'speech_recognition';

  const setHearingSpeech = (active: boolean) => {
    if (lastReportedSpeech !== active) {
      lastReportedSpeech = active;
      callbacks.onSpeechStateChange?.(active);
    }
  };

  const releaseMeterAndRecorder = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (recorder) {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      } catch {
        // ignore
      }
      recorder = null;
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
    callbacks.onAmplitude(0);
  };

  const releaseRecognition = () => {
    if (srStartGuardTimer !== null) {
      window.clearTimeout(srStartGuardTimer);
      srStartGuardTimer = null;
    }
    if (srEndDebounceTimer !== null) {
      window.clearTimeout(srEndDebounceTimer);
      srEndDebounceTimer = null;
    }
    if (recognition) {
      recognition.onstart = null;
      recognition.onaudiostart = null;
      recognition.onspeechstart = null;
      recognition.onspeechend = null;
      recognition.onnomatch = null;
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
  };

  const cleanupHardware = () => {
    if (safetyTimer !== null) {
      window.clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    setHearingSpeech(false);
    releaseRecognition();
    releaseMeterAndRecorder();
  };

  const acquireUserMediaStream = async (): Promise<{
    ok: true;
    stream: MediaStream;
    acquiredSpecificDevice: boolean;
  } | {
    ok: false;
    code: VyboVoiceErrorCode;
    message: string;
  }> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      return {
        ok: false,
        code: 'MIC_UNAVAILABLE',
        message: tx(
          language,
          'Tu navegador no expone acceso directo al micrófono.',
          'Your browser does not expose microphone device capture.'
        ),
      };
    }

    try {
      if (wantsSpecificDevice) {
        try {
          const s = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: { exact: preferredDeviceId },
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          return { ok: true, stream: s, acquiredSpecificDevice: true };
        } catch (devErr) {
          const devErrName = devErr instanceof DOMException ? devErr.name : '';
          if (
            devErrName === 'NotFoundError' ||
            devErrName === 'OverconstrainedError'
          ) {
            const s = await navigator.mediaDevices.getUserMedia({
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
            return { ok: true, stream: s, acquiredSpecificDevice: false };
          }
          throw devErr;
        }
      }

      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      return { ok: true, stream: s, acquiredSpecificDevice: false };
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      const denied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError';
      if (denied) {
        return {
          ok: false,
          code: 'MIC_PERMISSION_DENIED',
          message: diag.isEmbeddedIframe
            ? tx(
                language,
                'Permiso de micrófono denegado o bloqueado en esta vista integrada. Habilítalo en tu navegador o escribe abajo.',
                'Microphone permission denied or blocked inside this embedded view. Allow mic access in browser settings or type below.'
              )
            : tx(
                language,
                'Permiso de micrófono denegado. Habilita el micrófono en la configuración del navegador o escribe abajo.',
                'Microphone permission denied. Allow mic access in browser settings or type below.'
              ),
        };
      }
      return {
        ok: false,
        code: 'MIC_UNAVAILABLE',
        message: tx(
          language,
          'No se detectó ningún micrófono disponible o está siendo usado por otra aplicación.',
          'No usable microphone was detected or another app holds exclusive access.'
        ),
      };
    }
  };

  const attachRmsMeter = async (
    targetStream: MediaStream,
    enableRecorderSilenceStop: boolean
  ) => {
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtxCtor) return;

      audioCtx = new AudioCtxCtor();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      const source = audioCtx.createMediaStreamSource(targetStream);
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
          if (
            enableRecorderSilenceStop &&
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
    } catch {
      // Non-fatal: voice input works without analyser
    }
  };

  const transcribeRecordedBlob = async (): Promise<void> => {
    if (cancelled || finished) return;
    const chunks = recordedChunks;
    recordedChunks = [];
    if (chunks.length === 0) {
      finished = true;
      cleanupHardware();
      callbacks.onStateChange?.('error');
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
      callbacks.onStateChange?.('unavailable');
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
      callbacks.onStateChange?.('error');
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

    callbacks.onStateChange?.('processing');
    releaseMeterAndRecorder();

    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/vybo/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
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
        callbacks.onStateChange?.(res.status === 503 ? 'unavailable' : 'error');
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
        callbacks.onStateChange?.('error');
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
      callbacks.onStateChange?.('error');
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

  const startRecorderCaptureMode = async (
    preAcquiredStream?: MediaStream
  ): Promise<boolean> => {
    if (cancelled || finished) return false;
    activeMode = 'recorder';
    let targetStream = preAcquiredStream ?? null;
    if (!targetStream) {
      callbacks.onStateChange?.('requesting_permission');
      const acq = await acquireUserMediaStream();
      if (cancelled || finished) {
        if (acq.ok) {
          acq.stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
        }
        return false;
      }
      if (!acq.ok) {
        finished = true;
        cleanupHardware();
        callbacks.onStateChange?.('error');
        callbacks.onError(acq.code, acq.message);
        return false;
      }
      targetStream = acq.stream;
    }

    stream = targetStream;
    recordedChunks = [];
    detectedSpeechAtMs = 0;
    lastVoiceActivityMs = 0;
    autoEndTriggered = false;

    try {
      if (typeof MediaRecorder === 'undefined') {
        throw new Error('MediaRecorder unsupported');
      }
      const mime = pickSupportedRecorderMime();
      recorder = mime
        ? new MediaRecorder(targetStream, { mimeType: mime })
        : new MediaRecorder(targetStream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunks.push(ev.data);
        }
      };
      recorder.start(250);
    } catch {
      finished = true;
      cleanupHardware();
      callbacks.onStateChange?.('unavailable');
      callbacks.onError(
        'TRANSCRIPTION_UNAVAILABLE',
        tx(
          language,
          'Este navegador no soporta grabación de voz compatible.',
          'This browser does not support compatible voice recording.'
        )
      );
      return false;
    }

    await attachRmsMeter(targetStream, true);
    if (!finished && !cancelled) {
      callbacks.onStateChange?.('listening');
    }
    return true;
  };

  const finalizeSpeechTranscript = (transcript: string) => {
    const clean = transcript.trim();
    if (!clean || finished || cancelled) return;
    finished = true;
    cleanupHardware();
    callbacks.onStateChange?.('processing');
    callbacks.onFinalTranscript(clean);
  };

  // Start flow cleanly:
  // Step 1: Request mic permission via getUserMedia when available so Android shows & persists
  // the real OS/site permission grant and enumerates devices cleanly.
  callbacks.onStateChange?.('requesting_permission');

  const permState = await checkMicrophonePermissionState();
  if (permState === 'denied') {
    callbacks.onStateChange?.('error');
    callbacks.onError(
      'MIC_PERMISSION_DENIED',
      tx(
        language,
        'Permiso de micrófono denegado. Habilita el micrófono en la configuración del navegador o escribe abajo.',
        'Microphone permission is denied. Enable mic access in browser settings or type below.'
      )
    );
    return { stop: () => {}, cancel: () => {} };
  }

  let acquiredSpecificDevice = false;
  if (typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function') {
    const acq = await acquireUserMediaStream();
    if (cancelled) {
      if (acq.ok) {
        acq.stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }
      return { stop: () => {}, cancel: () => {} };
    }
    if (!acq.ok) {
      callbacks.onStateChange?.('error');
      callbacks.onError(acq.code, acq.message);
      return { stop: () => {}, cancel: () => {} };
    }
    stream = acq.stream;
    acquiredSpecificDevice = acq.acquiredSpecificDevice;
  }

  // Decide capture mode cleanly WITHOUT Android hardware contention:
  // 1) If user picked a specific non-default mic AND server transcription is ready, stay on recorder mode with that exact stream.
  // 2) If browser lacks SpeechRecognition, use recorder mode (requires server transcription).
  // 3) Otherwise use SpeechRecognition:
  //    CRITICAL ANDROID FIX: Release the getUserMedia stream BEFORE calling sr.start() on mobile/Android!
  //    On Android Chrome & installed PWAs, holding an active getUserMedia/AudioContext stream blocks Android's
  //    Google Speech Services from capturing microphone audio (causing silent onend or audio-capture errors).
  const preferDedicatedRecorder = Boolean(
    (!SpeechCtor || (acquiredSpecificDevice && serverTranscriptionAvailable)) &&
      stream &&
      diag.hasMediaRecorder &&
      serverTranscriptionAvailable
  );

  if (preferDedicatedRecorder && stream) {
    const started = await startRecorderCaptureMode(stream);
    if (!started && !finished && !cancelled) {
      finished = true;
      cleanupHardware();
    }
  } else if (SpeechCtor) {
    activeMode = 'speech_recognition';

    if (diag.isMobile || diag.isAndroid) {
      // Release getUserMedia stream before SpeechRecognition acquires Android hardware mic
      releaseMeterAndRecorder();
    } else if (stream) {
      // Desktop browsers allow simultaneous AudioContext RMS metering without mic contention
      await attachRmsMeter(stream, false);
    }

    if (acquiredSpecificDevice && !serverTranscriptionAvailable) {
      callbacks.onNotice?.(
        tx(
          language,
          'El reconocimiento rápido del navegador usa el micrófono del sistema.',
          'Browser live dictation uses the system default microphone.'
        )
      );
    }

    const startBrowserSpeechRecognition = () => {
      if (finished || cancelled) return;
      try {
        const sr = new SpeechCtor();
        recognition = sr;
        // Android Chrome & PWAs handle continuous=true unreliably (stalls/drops audio);
        // single-utterance mode re-armed cleanly by hands-free loop is reliable on Android.
        sr.continuous = !diag.isAndroid && !diag.isMobile && Boolean(handsFreeMode);
        sr.interimResults = true;
        sr.maxAlternatives = 1;
        sr.lang = language === 'en' ? 'en-US' : 'es-ES';

        let recognitionStarted = false;
        let fatalSpeechError: string | null = null;

        srStartGuardTimer = window.setTimeout(() => {
          srStartGuardTimer = null;
          if (!recognitionStarted && !finished && !cancelled) {
            // Recognition engine stalled before opening audio
            releaseRecognition();
            if (serverTranscriptionAvailable && diag.hasGetUserMedia && diag.hasMediaRecorder) {
              void startRecorderCaptureMode();
            } else {
              finished = true;
              cleanupHardware();
              callbacks.onStateChange?.('error');
              callbacks.onError(
                'MIC_UNAVAILABLE',
                tx(
                  language,
                  'El servicio de voz del navegador no respondió. Pulsa reintentar o escribe abajo.',
                  'Browser speech service did not start. Tap Retry or type below.'
                )
              );
            }
          }
        }, 4000);

        sr.onstart = () => {
          recognitionStarted = true;
          if (srStartGuardTimer !== null) {
            window.clearTimeout(srStartGuardTimer);
            srStartGuardTimer = null;
          }
          if (!finished && !cancelled) {
            callbacks.onStateChange?.('listening');
          }
        };

        sr.onaudiostart = () => {
          recognitionStarted = true;
          if (srStartGuardTimer !== null) {
            window.clearTimeout(srStartGuardTimer);
            srStartGuardTimer = null;
          }
          if (!finished && !cancelled) {
            callbacks.onStateChange?.('listening');
          }
        };

        sr.onspeechstart = () => {
          if (!finished && !cancelled) {
            setHearingSpeech(true);
            if (diag.isAndroid || diag.isMobile) {
              callbacks.onAmplitude(0.55);
            }
          }
        };

        sr.onspeechend = () => {
          if (!finished && !cancelled) {
            setHearingSpeech(false);
            if (diag.isAndroid || diag.isMobile) {
              callbacks.onAmplitude(0);
            }
          }
        };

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
            if (diag.isAndroid || diag.isMobile) {
              callbacks.onAmplitude(0.68);
            }
            callbacks.onInterimText(latestSpeechText);
            if (srEndDebounceTimer !== null) {
              window.clearTimeout(srEndDebounceTimer);
            }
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

        sr.onnomatch = () => {
          if (!finished && !cancelled) {
            setHearingSpeech(false);
          }
        };

        sr.onerror = (ev) => {
          if (finished || cancelled) return;
          fatalSpeechError = ev.error;
          if (srStartGuardTimer !== null) {
            window.clearTimeout(srStartGuardTimer);
            srStartGuardTimer = null;
          }

          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            finished = true;
            cleanupHardware();
            callbacks.onStateChange?.('error');
            callbacks.onError(
              'MIC_PERMISSION_DENIED',
              tx(
                language,
                'Permiso de reconocimiento de voz denegado o servicio bloqueado. Habilítalo en ajustes o escribe abajo.',
                'Speech recognition permission denied or service blocked. Enable mic access in settings or type below.'
              )
            );
            return;
          }

          if (ev.error === 'audio-capture') {
            // Hardware mic unavailable or locked by another component -> fall back to MediaRecorder if server transcription is ready
            releaseRecognition();
            if (serverTranscriptionAvailable && diag.hasGetUserMedia && diag.hasMediaRecorder) {
              void startRecorderCaptureMode();
            } else {
              finished = true;
              cleanupHardware();
              callbacks.onStateChange?.('error');
              callbacks.onError(
                'MIC_UNAVAILABLE',
                tx(
                  language,
                  'No se pudo capturar audio desde el micrófono en este dispositivo.',
                  'Could not capture microphone audio on this device.'
                )
              );
            }
            return;
          }

          if (ev.error === 'network') {
            releaseRecognition();
            if (serverTranscriptionAvailable && diag.hasGetUserMedia && diag.hasMediaRecorder) {
              void startRecorderCaptureMode();
            } else {
              finished = true;
              cleanupHardware();
              callbacks.onStateChange?.('error');
              callbacks.onError(
                'TRANSCRIPTION_FAILED',
                tx(
                  language,
                  'Error de red en el reconocimiento de voz del navegador.',
                  'Browser speech recognition network error.'
                )
              );
            }
            return;
          }

          if (ev.error === 'aborted') {
            finished = true;
            cleanupHardware();
            callbacks.onStateChange?.('idle');
            callbacks.onError(
              'ABORTED',
              tx(language, 'Escucha cancelada.', 'Listening cancelled.')
            );
          }
        };

        sr.onend = () => {
          if (srStartGuardTimer !== null) {
            window.clearTimeout(srStartGuardTimer);
            srStartGuardTimer = null;
          }
          if (finished || cancelled) return;
          if (latestSpeechText && !fatalSpeechError) {
            finalizeSpeechTranscript(latestSpeechText);
            return;
          }
          if (
            fatalSpeechError &&
            fatalSpeechError !== 'no-speech' &&
            serverTranscriptionAvailable &&
            diag.hasGetUserMedia &&
            diag.hasMediaRecorder
          ) {
            releaseRecognition();
            void startRecorderCaptureMode();
            return;
          }
          finished = true;
          cleanupHardware();
          callbacks.onStateChange?.('error');
          callbacks.onError(
            'NO_SPEECH_DETECTED',
            tx(
              language,
              'No detecté voz clara. Toca reintentar o habla más cerca del micrófono.',
              'No clear speech detected. Tap Retry or speak closer to the mic.'
            )
          );
        };

        sr.start();
      } catch {
        releaseRecognition();
        if (serverTranscriptionAvailable && diag.hasGetUserMedia && diag.hasMediaRecorder) {
          void startRecorderCaptureMode();
        } else {
          finished = true;
          cleanupHardware();
          callbacks.onStateChange?.('unavailable');
          callbacks.onError(
            'TRANSCRIPTION_UNAVAILABLE',
            tx(
              language,
              'No se pudo iniciar el reconocimiento de voz en este navegador.',
              'Could not start speech recognition in this browser.'
            )
          );
        }
      }
    };

    startBrowserSpeechRecognition();
  } else {
    cleanupHardware();
    callbacks.onStateChange?.('unavailable');
    callbacks.onError(
      'TRANSCRIPTION_UNAVAILABLE',
      tx(
        language,
        'El reconocimiento de voz no es compatible con este navegador. Usa el cuadro de texto.',
        'Voice recognition is not supported in this browser. Use the text input below.'
      )
    );
    return { stop: () => {}, cancel: () => {} };
  }

  const stopNow = () => {
    if (finished || cancelled) return;
    if (latestSpeechText) {
      finalizeSpeechTranscript(latestSpeechText);
      return;
    }
    if (activeMode === 'speech_recognition' && recognition) {
      try {
        recognition.stop();
        return;
      } catch {
        // fall through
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
    callbacks.onStateChange?.('error');
    callbacks.onError(
      'NO_SPEECH_DETECTED',
      tx(language, 'No se detectó audio.', 'No speech was captured.')
    );
  };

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
      callbacks.onStateChange?.('idle');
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
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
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
                const wave =
                  0.55 + Math.abs(Math.sin(performance.now() * 0.012)) * 0.45;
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
          const wave =
            0.52 + Math.abs(Math.sin(performance.now() * 0.011)) * 0.45;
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
