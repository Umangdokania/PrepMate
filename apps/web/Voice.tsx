import { useEffect, useRef, useState } from "react";
import { speechLanguage } from "./ReadAloud";
import { Mic, Video } from "lucide-react";
import { Notice } from "./ui";
export interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((e: {
        results: { isFinal: boolean; 0: { transcript: string } }[];
        resultIndex: number;
      }) => void)
    | null;
  onerror: ((event: {error:string}) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
  stop(): void;
}
export type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function VoiceControls({
  language, onTranscript,
}: {
  language: string;
  onTranscript: (s: string) => void;
}) {
  const rec = useRef<Recognition | null>(null),
    media = useRef<MediaStream | null>(null),
    vid = useRef<HTMLVideoElement>(null),
    [listening, setListening] = useState(false),
    [camera, setCamera] = useState(false),
    [error, setError] = useState("");
  const [interim,preview] = useState("");
  const [pending,opening] = useState(false);
  const ctor =
    (window as SpeechWindow).SpeechRecognition ||
    (window as SpeechWindow).webkitSpeechRecognition;
  useEffect(
    () => () => {
      const old = rec.current;
      rec.current = null;
      old?.abort();
      media.current?.getTracks().forEach((t) => t.stop());
      window.speechSynthesis?.cancel();
    },
    [],
  );
  return (
    <>
      <div className="actions">
        {ctor && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (listening) {
                rec.current?.stop();
                return;
              }
              if (
                !confirm(
                  "Allow microphone transcription? Your browser may send speech to its recognition service. Edit the text before submitting.",
                )
              )
                return;
              setError("");
              window.speechSynthesis?.cancel();
              const r = new ctor();
              rec.current = r;
              r.lang = speechLanguage(language);
              r.interimResults = true;
              r.continuous = true;
              r.onresult = (e) => {
                if (rec.current !== r) return;
                let partial = "";
                for (let i = e.resultIndex; i < e.results.length; i++)
                  if (e.results[i].isFinal)
                    onTranscript(e.results[i][0].transcript);
                  else partial += e.results[i][0].transcript;
                preview(partial);
              };
              r.onerror = (event) => {
                if (rec.current !== r) return;
                preview("");
                setError(
                  event.error === "no-speech" ? "No speech detected. Try again and speak after dictation starts." :
                  event.error === "audio-capture" ? "No microphone available. Check your input device." :
                  event.error === "network" ? "Speech service unreachable. Check your connection or use keyboard dictation." :
                  event.error === "not-allowed" || event.error === "service-not-allowed" ?
                    "Allow microphone and speech access in browser and system settings, or use keyboard dictation." :
                    "Browser transcription unavailable. Use keyboard dictation or type your answer.",
                );
                setListening(false);
              };
              r.onend = () => {
                if (rec.current !== r) return;
                rec.current = null;
                preview("");
                setListening(false);
              };
              try {
                r.start();
                setListening(true);
              } catch {
                setError("Could not start transcription.");
              }
            }}
          >
            <Mic size={16} />
            {listening ? "Stop dictation" : "Dictate answer"}
          </button>
        )}
        {!ctor && <p>Browser dictation is unavailable here. Use keyboard dictation or type your answer.</p>}
        {navigator.mediaDevices?.getUserMedia && (
          <button
            className="btn"
            disabled={pending}
            onClick={async () => {
              if (camera) {
                media.current?.getTracks().forEach((t) => t.stop());
                media.current = null;
                setCamera(false);
                return;
              }
              if (
                !confirm(
                  "Enable a local camera preview? No frames are stored or scored.",
                )
              )
                return;
              try {
                opening(true);
                const stream = await navigator.mediaDevices.getUserMedia({
                  video: true,
                  audio: false,
                });
                if (!vid.current) {
                  stream.getTracks().forEach((t) => t.stop());
                  return;
                }
                media.current = stream;
                vid.current.srcObject = stream;
                setCamera(true);
              } catch {
                setError("Camera access unavailable.");
              } finally {
                opening(false);
              }
            }}
          >
            <Video size={16} />
            {camera ? "Disable camera" : "Preview camera"}
          </button>
        )}
      </div>
      {listening && <MicWave />}
      {interim && <p aria-live="polite">{interim}</p>}
      <video ref={vid} hidden={!camera} muted autoPlay playsInline />
      <Notice text={error} />
    </>
  );
}

function MicWave() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) return;
    let done = false, frame = 0;
    let context: AudioContext | undefined, stream: MediaStream | undefined;
    function stop() {
      done = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      void context?.close();
    }
    async function start() {
      const paint = canvas.current?.getContext("2d");
      if (!paint) return;
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (done) return stop();
      context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      function draw() {
        if (done || !paint) return;
        analyser.getByteTimeDomainData(samples);
        paint.clearRect(0,0,512,64);
        paint.strokeStyle = "#818cf8";
        paint.lineWidth = 2;
        paint.beginPath();
        samples.forEach((value,x) => paint.lineTo(x,32+(value-128)*0.55));
        paint.stroke();
        frame = requestAnimationFrame(draw);
      }
      draw();
    }
    void start().catch(stop);
    return stop;
  },[]);
  return <canvas aria-label="Live microphone waveform" ref={canvas} width={512} height={64} style={{maxWidth:"100%"}} />;
}
