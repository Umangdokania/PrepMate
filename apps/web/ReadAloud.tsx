import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";

export function ReadAloud({
  text,
  language,
  questionId,
}: {
  text: string;
  language: string;
  questionId?: string;
}) {
  const synth = window.speechSynthesis;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [choice, setChoice] = useState(
    () => localStorage.getItem("interviewiq.voice") || "",
  );
  const [rate, setRate] = useState(() => Number(localStorage.getItem("interviewiq.rate")) || 0.9);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem("interviewiq.volume") ?? "0.7"));
  const [message, setMessage] = useState("");
  useEffect(() => {
    const refresh = () => setVoices(synth.getVoices());
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => synth.removeEventListener("voiceschanged", refresh);
  }, [synth]);
  useEffect(() => {
    setMessage("");
    return () => synth.cancel();
  }, [synth, text]);
  const lang = speechLanguage(language);
  const matches = voices.filter(
    (v) =>
      v.lang.split(/[-_]/)[0].toLowerCase() ===
      lang.split("-")[0].toLowerCase(),
  );
  const voice =
    matches.find((v) => v.voiceURI === choice) ||
    matches.find((v) => /natural|enhanced|premium/i.test(v.name)) ||
    matches.find((v) => v.default) ||
    matches[0];
  const [automatic, setAutomatic] = useState(false);
  const lastSpoken = useRef<string | undefined>(undefined);
  const speak = useCallback(() => {
    synth.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = voice?.lang || lang;
    if (voice) speech.voice = voice;
    speech.rate = rate;
    speech.pitch = 1;
    speech.volume = volume;
    speech.onerror = (e) => {
      if (!["canceled", "interrupted"].includes(e.error))
        setMessage("Playback unavailable. Try another voice.");
    };
    setMessage("");
    synth.speak(speech);
  }, [synth, text, voice, lang, rate, volume]);
  useEffect(() => {
    if (automatic && questionId && lastSpoken.current !== questionId) {
      lastSpoken.current = questionId;
      speak();
    }
  }, [automatic, questionId, speak]);
  return (
    <div className="actions">
      <details className="voice-options"><summary>Voice settings</summary>
      {questionId && <label className="check">
        <input type="checkbox" checked={automatic} onChange={event => {
          const enabled = event.target.checked;
          setAutomatic(enabled);
          if (enabled) {
            lastSpoken.current = questionId;
            speak();
          } else synth.cancel();
        }} />
        Read each question automatically
      </label>}
      <select
        aria-label="Interviewer voice"
        value={matches.some((v) => v.voiceURI === choice) ? choice : ""}
        onChange={(e) => {
          synth.cancel();
          setChoice(e.target.value);
          localStorage.setItem("interviewiq.voice", e.target.value);
        }}
      >
        <option value="">Automatic voice</option>
        {matches.map((v) => (
          <option key={v.voiceURI} value={v.voiceURI}>
            {v.name} · {v.lang}
          </option>
        ))}
      </select>
      <label>Speed {rate.toFixed(2)}×
        <input type="range" min="0.65" max="1.25" step="0.05" value={rate}
          onChange={(e) => {
            setRate(Number(e.target.value));
            localStorage.setItem("interviewiq.rate", e.target.value);
          }} />
      </label>
      <label>Volume {Math.round(volume * 100)}%
        <input type="range" min="0.1" max="1" step="0.05" value={volume}
          onChange={(e) => {
            setVolume(Number(e.target.value));
            localStorage.setItem("interviewiq.volume", e.target.value);
          }} />
      </label>
      </details>
      <button
        className="btn"
        onClick={speak}
      >
        <Volume2 size={16} /> Read question aloud
      </button>
      <button className="btn" onClick={() => synth.cancel()}>
        Stop playback
      </button>
      <span role="status">{message}</span>
    </div>
  );
}

export function speechLanguage(language:string) {
  const names: Record<string, string> = {
    english: "en",
    hindi: "hi",
    bengali: "bn",
    spanish: "es",
    french: "fr",
    german: "de",
    tamil: "ta",
    marathi: "mr",
    telugu: "te",
    gujarati: "gu",
  };
  return names[language.toLowerCase()] ||
    (/^[a-z]{2,3}(-[a-z0-9]+)*$/i.test(language)
      ? language
      : navigator.language);
}
