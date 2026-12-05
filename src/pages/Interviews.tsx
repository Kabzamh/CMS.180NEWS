import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Plus,
  Trash2,
  Pencil,
  Square,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Download,
  Upload,
  Waves,
  Volume2,
  Radio,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, errMsg } from '../lib/api';
import { useDebounced } from '../hooks/useLoad';
import { PageHeader, Card, Button, Input, TextArea, Spinner, ErrorBox, Toast, Empty, fmtDate, Pill } from '../components/ui';
import { getSpeechRecognition, type SpeechRecognitionLike } from '../lib/speech';
import type { Interview, InterviewStatus, TranscriptSegment } from '../lib/types';

const STATUS_LABEL: Record<InterviewStatus, string> = {
  draft: 'Draft',
  recorded: 'Recorded',
  transcribed: 'Transcribed',
  published: 'Published',
};

const STATUS_COLOR: Record<InterviewStatus, string> = {
  draft: 'bg-muted text-muted',
  recorded: 'bg-blue-100 text-blue-800',
  transcribed: 'bg-amber-100 text-amber-800',
  published: 'bg-green-100 text-green-800',
};

function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h > 0 ? `${h}:${String(mm).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

interface StudioSegment extends TranscriptSegment {
  id: number;
}

let segIdCounter = 0;

export default function InterviewsPage() {
  const [q, setQ] = useState('');
  const debouncedQ = useDebounced(q, 300);
  const list = useApi<{ interviews: Interview[] }>(() => api(`/api/interviews${debouncedQ ? `?q=${encodeURIComponent(debouncedQ)}` : ''}`), [debouncedQ]);
  const [openId, setOpenId] = useState<number | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [guest, setGuest] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<InterviewStatus>('draft');
  const [audioUrl, setAudioUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [delId, setDelId] = useState<number | null>(null);

  // ---- Studio recording state ----
  const [recording, setRecording] = useState(false);
  const [recordingElapsed, setRecordingElapsed] = useState(0);
  const [waveform, setWaveform] = useState<number[]>(() => Array(48).fill(4));
  const [playbackWaveform, setPlaybackWaveform] = useState<number[]>([]);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<'host' | 'guest'>('host');
  const [speechSupported] = useState(() => !!getSpeechRecognition());
  const [segments, setSegments] = useState<StudioSegment[]>([]);
  const [hostName, setHostName] = useState('Host');
  const [audioLevel, setAudioLevel] = useState(0);
  const [showUpload, setShowUpload] = useState(false);

  const audioChunksRef = useRef<BlobPart[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioElRef = useRef<HTMLAudioElement>(null);
  const waveformTrackRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recordStartRef = useRef(0);
  const recordBaseRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const waveformHistoryRef = useRef<number[]>([]);
  const activeSpeakerRef = useRef<'host' | 'guest'>('host');
  const pausedRef = useRef(false);
  const pauseStartRef = useRef(0);

  useEffect(() => {
    document.title = 'Interview Recorder · 180news Newsroom CMS';
  }, []);

  const interviews = list.data?.interviews || [];

  const openInterview = (i?: Interview) => {
    setRecording(false);
    setRecordingElapsed(0);
    setWaveform(Array(48).fill(4));
    setPlaybackWaveform([]);
    setRecordedDuration(0);
    setPlaybackTime(0);
    setIsPlaying(false);
    setSegments([]);
    setActiveSpeaker('host');
    activeSpeakerRef.current = 'host';
    setAudioLevel(0);
    if (i) {
      setOpenId(i.id);
      setTitle(i.title);
      setGuest(i.guest);
      setSummary(i.summary);
      setBody(i.body);
      setStatus(i.status);
      setAudioUrl(i.audio_url || '');
    } else {
      setOpenId('new');
      setTitle('');
      setGuest('');
      setSummary('');
      setBody('');
      setStatus('draft');
      setAudioUrl('');
    }
  };

  const close = () => {
    stopRecording();
    setOpenId(null);
  };

  // ---- Recording logic ----
  const sampleWaveform = () => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    const next = new Array(48).fill(4);
    for (let i = 0; i < 48; i++) {
      const idx = Math.floor((i / 48) * data.length);
      const v = Math.abs(data[idx] - 128);
      next[i] = 4 + (v / 128) * 44;
    }
    setWaveform(next);
    const peak = Math.max(...Array.from(data)) / 255;
    waveformHistoryRef.current.push(peak);
    setAudioLevel(peak);
    rafRef.current = requestAnimationFrame(sampleWaveform);
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setSegments([]);
      setActiveSpeaker('host');
      activeSpeakerRef.current = 'host';
      setRecordingElapsed(0);
      setPlaybackWaveform([]);
      waveformHistoryRef.current = [];
      recordStartRef.current = performance.now();
      recordBaseRef.current = 0;
      pausedRef.current = false;
      setRecording(true);
      setIsPlaying(false);
      setPlaybackTime(0);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
        rafRef.current = requestAnimationFrame(sampleWaveform);
      }

      timerRef.current = window.setInterval(() => {
        if (!pausedRef.current) {
          setRecordingElapsed((recordBaseRef.current + (performance.now() - recordStartRef.current)) / 1000);
        }
      }, 200);

      const SpeechRecognitionCtor = getSpeechRecognition();
      if (SpeechRecognitionCtor) {
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = 'en-ZA';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
          let finalText = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) finalText += res[0].transcript + ' ';
          }
          const text = finalText.trim();
          if (text) {
            const start = (recordBaseRef.current + (performance.now() - recordStartRef.current)) / 1000;
            setSegments((prev) => [...prev, {
              id: ++segIdCounter,
              start,
              speaker: activeSpeakerRef.current === 'host' ? hostName : (guest.trim() || 'Guest'),
              text,
            }]);
          }
        };
        recognition.onerror = () => {};
        recognitionRef.current = recognition;
        recognition.start();
      } else {
        recognitionRef.current = null;
      }
    } catch {
      setToast('Could not reach the microphone. Check your browser permissions.');
      setTimeout(() => setToast(null), 3500);
    }
  };

  const stopRecording = () => {
    if (!recording) return;
    mediaRecorderRef.current?.stop();
    recognitionRef.current?.stop();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearInterval(timerRef.current);
    audioCtxRef.current?.close().catch(() => {});
    rafRef.current = null;
    timerRef.current = null;
    audioCtxRef.current = null;
    analyserRef.current = null;
    setWaveform(Array(48).fill(4));
    setRecordedDuration(recordingElapsed);
    setAudioLevel(0);

    const history = waveformHistoryRef.current;
    const bars = 140;
    if (history.length) {
      const resampled: number[] = [];
      for (let i = 0; i < bars; i++) {
        const start = Math.floor((i / bars) * history.length);
        const end = Math.max(start + 1, Math.floor(((i + 1) / bars) * history.length));
        const slice = history.slice(start, end);
        const avg = slice.reduce((a, v) => a + v, 0) / (slice.length || 1);
        resampled.push(6 + avg * 40);
      }
      setPlaybackWaveform(resampled);
    }
    setRecording(false);
    setStatus('recorded');
  };

  const pauseRecording = () => {
    if (!recording || pausedRef.current) return;
    pausedRef.current = true;
    pauseStartRef.current = performance.now();
    recognitionRef.current?.stop();
  };

  const resumeRecording = () => {
    if (!recording || !pausedRef.current) return;
    pausedRef.current = false;
    recordBaseRef.current += (performance.now() - pauseStartRef.current) / 1000;
    const SpeechRecognitionCtor = getSpeechRecognition();
    if (SpeechRecognitionCtor && recognitionRef.current) {
      try { recognitionRef.current.start(); } catch { /* already started */ }
    }
  };

  const toggleSpeaker = (who: 'host' | 'guest') => {
    setActiveSpeaker(who);
    activeSpeakerRef.current = who;
  };

  // ---- Playback logic ----
  const togglePlayback = () => {
    const el = audioElRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.play();
      setIsPlaying(true);
    }
  };

  const seekTo = (t: number) => {
    const el = audioElRef.current;
    if (!el) return;
    el.currentTime = t;
    el.play();
    setIsPlaying(true);
  };

  const skipBack = () => {
    const el = audioElRef.current;
    if (!el) return;
    seekTo(Math.max(0, el.currentTime - 5));
  };

  const skipForward = () => {
    const el = audioElRef.current;
    if (!el) return;
    seekTo(Math.min(recordedDuration, el.currentTime + 5));
  };

  const seekFromWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const track = waveformTrackRef.current;
    if (!track || !recordedDuration) return;
    const rect = track.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    seekTo(fraction * recordedDuration);
  };

  // ---- Transcript management ----
  const addManualSegment = () => {
    setSegments((prev) => [...prev, {
      id: ++segIdCounter,
      start: recordedDuration,
      speaker: activeSpeakerRef.current === 'host' ? hostName : (guest.trim() || 'Guest'),
      text: '',
    }]);
  };

  const updateSegment = (id: number, text: string) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  };

  const deleteSegment = (id: number) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
  };

  const cycleSegmentSpeaker = (id: number) => {
    setSegments((prev) => prev.map((s) => {
      if (s.id !== id) return s;
      const next = s.speaker === hostName ? (guest.trim() || 'Guest') : hostName;
      return { ...s, speaker: next };
    }));
  };

  const exportTranscript = () => {
    const text = segments
      .map((s) => `[${fmtClock(s.start)}] ${s.speaker}: ${s.text.trim()}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'interview').replace(/[^a-z0-9]+/gi, '-')}-transcript.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onUploadAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setShowUpload(false);
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    setStatus('recorded');
    setToast('Audio file loaded. You can play it and add transcript notes.');
    setTimeout(() => setToast(null), 3000);
    e.target.value = '';
  };

  const save = async () => {
    setSaving(true);
    try {
      const transcriptText = segments
        .map((s) => `[${fmtClock(s.start)}] ${s.speaker}: ${s.text.trim()}`)
        .join('\n');
      const payload = {
        title: title.trim() || 'Untitled interview',
        guest: guest.trim(),
        summary: summary.trim(),
        body: transcriptText || body,
        status,
        audio_url: audioUrl.trim() || null,
      };
      if (openId === 'new') {
        await api('/api/interviews', { method: 'POST', body: payload });
        setToast('Interview created.');
      } else if (openId) {
        await api('/api/interviews', { method: 'PUT', body: { id: openId, ...payload } });
        setToast('Interview saved.');
      }
      close();
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  const remove = async () => {
    if (!delId) return;
    try {
      await api('/api/interviews', { method: 'DELETE', body: { id: delId } });
      setToast('Interview deleted.');
      if (openId === delId) close();
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setDelId(null);
      setTimeout(() => setToast(null), 2500);
    }
  };

  useEffect(() => {
    return () => {
      mediaRecorderRef.current?.state !== 'inactive' && mediaRecorderRef.current?.stop();
      recognitionRef.current?.stop();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) window.clearInterval(timerRef.current);
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Interview Recorder"
        description="Record voice interviews in studio quality — live waveform, speaker tagging, AI transcription, and a clickable transcript you can seek and edit."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => openInterview()}>
            New interview
          </Button>
        }
      />

      <div className="mb-4 max-w-sm">
        <Input placeholder="Search interviews…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_440px]">
        <div>
          {list.loading && !list.data ? (
            <Spinner label="Loading interviews" />
          ) : list.error ? (
            <ErrorBox message={list.error} onRetry={() => list.reload()} />
          ) : interviews.length === 0 ? (
            <Card>
              <Empty icon={<Mic className="h-8 w-8" />} title="No interviews yet">
                Record a voice interview in studio mode — it will appear here with its transcript and audio.
              </Empty>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {interviews.map((i) => (
                <Card
                  key={i.id}
                  className={`cursor-pointer p-4 transition-colors hover:border-navy ${openId === i.id ? 'border-navy' : ''}`}
                >
                  <div onClick={() => openInterview(i)}>
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <h3 className="min-w-0 flex-1 truncate font-extrabold text-ink">{i.title}</h3>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_COLOR[i.status]}`}>
                        {STATUS_LABEL[i.status]}
                      </span>
                    </div>
                    {i.guest ? <p className="mb-1 text-sm text-muted">with {i.guest}</p> : null}
                    <p className="line-clamp-3 text-sm text-body whitespace-pre-wrap">{i.summary || i.body || 'No content yet.'}</p>
                    <p className="mt-2 text-xs text-muted">{i.author_name} · {fmtDate(i.updated_at)}</p>
                  </div>
                  <div className="mt-2 flex gap-3">
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={(e) => { e.stopPropagation(); openInterview(i); }}
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={(e) => { e.stopPropagation(); setDelId(i.id); }}
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        {openId !== null && (
          <Card className="h-fit p-0 lg:sticky lg:top-6 overflow-hidden">
            {/* Setup mode */}
            {!recording && !audioUrl && !showUpload && (
              <div className="p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Radio className="h-5 w-5 text-brand" />
                  <h2 className="text-lg font-extrabold">Studio Recorder</h2>
                </div>

                <div className="space-y-3">
                  <Input label="Interview title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Interview title" />
                  <Input label="Guest name" value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="Guest name" />
                  <Input label="Your name (Host)" value={hostName} onChange={(e) => setHostName(e.target.value)} placeholder="Host name" />

                  <div className="rounded-xl border border-line bg-navy-deep p-4">
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={startRecording}
                        className="group relative flex h-20 w-20 items-center justify-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 transition-all hover:scale-105 hover:shadow-xl hover:shadow-brand/40 active:scale-95"
                        aria-label="Start recording"
                      >
                        <span className="absolute inset-0 animate-ping rounded-full bg-brand opacity-20" />
                        <Mic className="relative h-8 w-8" />
                      </button>
                    </div>
                    <p className="mt-3 text-center text-sm font-bold text-brand-bright">Start Studio Recording</p>
                    <p className="mt-1 text-center text-[12px] text-white/60">
                      {speechSupported
                        ? 'Live waveform, speaker tagging, and AI transcription will activate.'
                        : 'Recording works everywhere. Live transcription needs Chrome or Edge.'}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <Button variant="outline" icon={<Upload className="h-4 w-4" />} onClick={() => setShowUpload(true)}>
                      Upload audio
                    </Button>
                    <Button variant="ghost" onClick={close}>Cancel</Button>
                  </div>
                </div>
              </div>
            )}

            {/* Recording mode */}
            {recording && (
              <div className="bg-navy-deep p-5">
                <div className="mb-4 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-brand-bright">
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                    RECORDING
                  </span>
                  <span className="font-mono text-2xl font-extrabold text-white tabular-nums">{fmtClock(recordingElapsed)}</span>
                </div>

                <div className="mb-4 rounded-xl bg-black/30 p-4">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-white/50">
                    <span>LIVE WAVEFORM</span>
                    <span>{audioLevel > 0.7 ? 'Loud' : audioLevel > 0.3 ? 'Good' : 'Low'}</span>
                  </div>
                  <div className="flex h-20 items-end gap-[2px]">
                    {waveform.map((h, i) => (
                      <span
                        key={i}
                        className="w-full flex-1 rounded-sm bg-gradient-to-t from-brand to-brand-bright transition-[height] duration-75"
                        style={{ height: `${h}px` }}
                      />
                    ))}
                  </div>
                </div>

                <div className="mb-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSpeaker('host')}
                    className={`cursor-pointer border px-3 py-2.5 text-sm font-bold transition-colors ${
                      activeSpeaker === 'host'
                        ? 'border-brand-bright bg-brand-bright/15 text-brand-bright'
                        : 'border-white/20 text-white/70 hover:bg-white/5'
                    }`}
                  >
                    🎙 {hostName} speaking
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSpeaker('guest')}
                    className={`cursor-pointer border px-3 py-2.5 text-sm font-bold transition-colors ${
                      activeSpeaker === 'guest'
                        ? 'border-brand-bright bg-brand-bright/15 text-brand-bright'
                        : 'border-white/20 text-white/70 hover:bg-white/5'
                    }`}
                  >
                    🎙 {guest.trim() || 'Guest'} speaking
                  </button>
                </div>

                <div className="flex items-center justify-center gap-3">
                  {pausedRef.current ? (
                    <Button variant="navy" icon={<Play className="h-4 w-4" />} onClick={resumeRecording}>
                      Resume
                    </Button>
                  ) : (
                    <Button variant="outline" icon={<Pause className="h-4 w-4" />} onClick={pauseRecording} className="border-white/30 text-white hover:bg-white/10">
                      Pause
                    </Button>
                  )}
                  <Button variant="danger" icon={<Square className="h-4 w-4" />} onClick={stopRecording}>
                    Stop
                  </Button>
                </div>

                <p className="mt-3 text-center text-[12px] text-white/50">
                  Tap whoever is talking so the transcript tags the right speaker.
                </p>

                {segments.length > 0 && (
                  <div className="mt-4 max-h-48 space-y-1 overflow-y-auto rounded-lg bg-black/20 p-3">
                    {segments.slice(-8).map((seg) => (
                      <div key={seg.id} className="flex gap-2 border-l-2 border-brand-bright/40 px-2 py-1">
                        <span className="shrink-0 font-mono text-[10px] font-bold text-brand-bright">{fmtClock(seg.start)}</span>
                        <span className="min-w-0 flex-1 text-sm text-white/80">
                          <span className="font-bold text-white">{seg.speaker}:</span> {seg.text}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Upload mode */}
            {showUpload && (
              <div className="p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Upload className="h-5 w-5 text-brand" />
                  <h2 className="text-lg font-extrabold">Upload Audio</h2>
                </div>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-wash p-8 text-center transition-colors hover:border-navy hover:bg-navy-tint/20">
                  <Upload className="h-10 w-10 text-muted" />
                  <p className="mt-3 text-sm font-bold text-ink">Click to choose an audio file</p>
                  <p className="mt-1 text-xs text-muted">MP3, WAV, M4A, OGG — stored as a local preview</p>
                  <input type="file" accept="audio/*" className="hidden" onChange={onUploadAudio} />
                </label>
                <Button variant="ghost" className="mt-3" onClick={() => setShowUpload(false)}>
                  Cancel
                </Button>
              </div>
            )}

            {/* Studio playback mode */}
            {!recording && audioUrl && (
              <div className="p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Waves className="h-5 w-5 text-brand" />
                    <h2 className="text-lg font-extrabold">Studio Playback</h2>
                  </div>
                  <Button variant="outline" size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={exportTranscript}>
                    Export transcript
                  </Button>
                </div>

                <div className="mb-4 rounded-xl border border-line bg-paper p-4">
                  <audio
                    ref={audioElRef}
                    src={audioUrl}
                    className="hidden"
                    onTimeUpdate={(e) => setPlaybackTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setRecordedDuration(d);
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onEnded={() => setIsPlaying(false)}
                  />

                  <div className="flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={skipBack}
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-wash hover:text-ink"
                      aria-label="Skip back 5 seconds"
                    >
                      <SkipBack className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={togglePlayback}
                      className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-navy text-white shadow-lg transition-all hover:bg-navy-deep active:scale-95"
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
                    </button>
                    <button
                      type="button"
                      onClick={skipForward}
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-wash hover:text-ink"
                      aria-label="Skip forward 5 seconds"
                    >
                      <SkipForward className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-2 font-mono text-sm">
                    <span className="font-bold text-ink tabular-nums">{fmtClock(playbackTime)}</span>
                    <span className="text-off">/</span>
                    <span className="text-off tabular-nums">{fmtClock(recordedDuration)}</span>
                  </div>

                  {playbackWaveform.length > 0 && (
                    <div
                      ref={waveformTrackRef}
                      onClick={seekFromWaveformClick}
                      className="relative mt-4 flex h-16 cursor-pointer items-center gap-[2px] overflow-hidden rounded-lg bg-wash px-2"
                      role="slider"
                      aria-label="Scrub audio"
                      aria-valuemin={0}
                      aria-valuemax={recordedDuration}
                      aria-valuenow={playbackTime}
                    >
                      {playbackWaveform.map((h, i) => {
                        const barFraction = i / playbackWaveform.length;
                        const played = recordedDuration > 0 && barFraction <= playbackTime / recordedDuration;
                        return (
                          <span
                            key={i}
                            className={`w-full flex-1 rounded-sm ${played ? 'bg-navy' : 'bg-line-strong'}`}
                            style={{ height: `${h}px` }}
                          />
                        );
                      })}
                      {segments.map((seg, i) =>
                        recordedDuration > 0 ? (
                          <span
                            key={`tick-${i}`}
                            className="pointer-events-none absolute top-0 h-full w-0.5 bg-brand/70"
                            style={{ left: `${(seg.start / recordedDuration) * 100}%` }}
                            title={`${seg.speaker} · ${fmtClock(seg.start)}`}
                          />
                        ) : null
                      )}
                      <span
                        className="pointer-events-none absolute top-0 h-full w-0.5 bg-brand"
                        style={{ left: `${recordedDuration > 0 ? (playbackTime / recordedDuration) * 100 : 0}%` }}
                      />
                    </div>
                  )}
                  <p className="mt-2 text-center text-[11px] text-muted">Click the waveform or a transcript line to jump</p>
                </div>

                <div className="mb-3 flex items-center gap-2 rounded-lg bg-navy-tint/30 p-3">
                  <Volume2 className="h-4 w-4 text-navy" />
                  <div className="flex-1 text-xs text-muted">
                    <span className="font-bold text-ink">{hostName}</span> (Host) · <span className="font-bold text-ink">{guest.trim() || 'Guest'}</span> (Guest)
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setSegments([])}>Clear transcript</Button>
                </div>

                <div className="mb-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-muted">Transcript</h3>
                    <Button size="sm" variant="outline" icon={<Plus className="h-3.5 w-3.5" />} onClick={addManualSegment}>
                      Add line
                    </Button>
                  </div>
                  <div className="max-h-72 space-y-1 overflow-y-auto">
                    {segments.length === 0 ? (
                      <p className="px-1 py-4 text-sm text-muted">No transcript lines yet. {speechSupported ? 'Start recording for live AI transcription, or add a line manually.' : 'Add lines manually or upload audio.'}</p>
                    ) : (
                      segments.map((seg, i) => {
                        const next = segments[i + 1];
                        const active = playbackTime >= seg.start && (!next || playbackTime < next.start);
                        const isHost = seg.speaker === hostName;
                        return (
                          <div
                            key={seg.id}
                            className={`group flex gap-2 border-l-4 px-2 py-1.5 ${
                              active ? 'border-brand bg-brand-tint' : isHost ? 'border-navy bg-navy-tint/30' : 'border-emerald-500 bg-emerald-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => seekTo(seg.start)}
                              className="shrink-0 cursor-pointer font-mono text-xs font-bold text-navy hover:underline"
                              title="Jump to this moment"
                            >
                              {fmtClock(seg.start)}
                            </button>
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => cycleSegmentSpeaker(seg.id)}
                                className={`text-xs font-bold ${isHost ? 'text-navy' : 'text-emerald-600'} hover:underline`}
                              >
                                {seg.speaker}:
                              </button>
                              <textarea
                                value={seg.text}
                                onChange={(e) => updateSegment(seg.id, e.target.value)}
                                rows={1}
                                className="mt-0.5 w-full resize-none border-0 bg-transparent text-sm text-ink outline-none placeholder:text-off"
                                placeholder="Transcript text…"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteSegment(seg.id)}
                              className="shrink-0 cursor-pointer text-muted opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                              aria-label="Delete segment"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="space-y-3 border-t border-line pt-4">
                  <Input label="Interview title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Interview title" />
                  <Input label="Guest" value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="Guest name" />
                  <TextArea label="Summary" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Short summary" className="resize-y" />
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Status</label>
                    <select
                      className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-navy"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as InterviewStatus)}
                    >
                      <option value="draft">Draft</option>
                      <option value="recorded">Recorded</option>
                      <option value="transcribed">Transcribed</option>
                      <option value="published">Published</option>
                    </select>
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <Button loading={saving} onClick={save}>Save interview</Button>
                  <Button variant="outline" onClick={close}>Cancel</Button>
                </div>
              </div>
            )}

            {/* Edit mode (existing interview without audio) */}
            {!recording && !audioUrl && !showUpload && openId !== 'new' && (
              <div className="p-5">
                <h2 className="mb-3 text-lg font-extrabold">Edit interview</h2>
                <div className="space-y-3">
                  <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Interview title" />
                  <Input label="Guest" value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="Guest name" />
                  <TextArea label="Summary" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Short summary" className="resize-y" />
                  <TextArea label="Transcript / Notes" rows={10} value={body} onChange={(e) => setBody(e.target.value)} className="resize-y" placeholder="Transcript or notes" />
                  <Input label="Audio URL" value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} placeholder="https://…" />
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Status</label>
                    <select
                      className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-navy"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as InterviewStatus)}
                    >
                      <option value="draft">Draft</option>
                      <option value="recorded">Recorded</option>
                      <option value="transcribed">Transcribed</option>
                      <option value="published">Published</option>
                    </select>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <Button loading={saving} onClick={save}>Save</Button>
                  <Button variant="outline" onClick={close}>Cancel</Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>

      {delId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/70 p-4">
          <div className="w-full max-w-md border border-line bg-paper p-6">
            <h3 className="text-lg font-extrabold">Delete this interview?</h3>
            <p className="mt-2 text-sm text-muted">This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDelId(null)}>Cancel</Button>
              <Button variant="danger" onClick={remove}>Delete</Button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast message={toast} />}
    </>
  );
}
