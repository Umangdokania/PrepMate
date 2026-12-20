import { useEffect, useRef, useState } from "react";
import { speechLanguage } from "./ReadAloud";
import type { Recognition, SpeechWindow } from "./Voice";

type Props = {
  question: string;
  language: string;
  receive: (text: string) => void;
  submit: (text: string) => void;
  exit: () => void;
};

export function SpokenTurn({question, language, receive, submit, exit}: Props) {
  const [phase, setPhase] = useState("Speaking question");
  const [resume, setResume] = useState(false);
  const callbacks = useRef({receive, submit});
  callbacks.current = {receive, submit};
  const interrupt = useRef<() => void>(() => {});
  useEffect(() => {
    const synth = window.speechSynthesis;
    const browser = window as SpeechWindow;
    const Recognizer = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Recognizer || !synth) {
      setPhase("Voice conversation is unavailable in this browser.");
      return;
    }
    let active = true;
    let pending: number | undefined;
    let transcript = "";
    let recognition: Recognition | undefined;
    function listen() {
      if (!active || recognition || !Recognizer) return;
      setResume(false);
      const prefix = transcript ? transcript + " " : "";
      const listener = new Recognizer();
      recognition = listener;
      synth.cancel();
      listener.lang = speechLanguage(language);
      listener.continuous = false;
      listener.interimResults = true;
      let finalAnswer = "";
      let failed = false;
      listener.onresult = event => {
        if (!active || failed || recognition !== listener || pending !== undefined) return;
        let draft = prefix;
        finalAnswer = prefix;
        for (let i = 0; i < event.results.length; i++) {
          const part = event.results[i][0].transcript + " ";
          draft += part;
          if (event.results[i].isFinal) finalAnswer += part;
        }
        transcript = draft.trim().slice(0,6000);
        callbacks.current.receive(transcript);
      };
      listener.onerror = event => {
        if (!active || recognition !== listener) return;
        failed = true;
        setPhase("Dictation stopped (" + event.error + "). Return to text to review your answer.");
      };
      listener.onend = () => {
        if (!active || failed || recognition !== listener || pending !== undefined) return;
        const answer = finalAnswer.trim().slice(0,6000);
        if (!answer || answer === prefix.trim()) {
          setPhase("No complete answer heard. Return to text to try again.");
          return;
        }
        if (transcript !== answer) {
          setPhase("Part of your answer is unclear. Return to text to review it.");
          return;
        }
        setResume(true);
        interrupt.current = () => {
          if (!active || recognition !== listener) return;
          window.clearTimeout(pending);
          pending = undefined;
          recognition = undefined;
          listen();
        };
        setPhase("Sending in 4 seconds. Continue speaking or return to text to edit.");
        pending = window.setTimeout(() => {
          if (!active || failed) return;
          active = false;
          setPhase("Submitting answer");
          callbacks.current.submit(answer);
        }, 4000);
      };
      try {
        listener.start();
        setPhase("Listening · pause when your answer is complete");
      } catch {
        setPhase("Microphone unavailable. Return to text to continue.");
      }
    }
    interrupt.current = listen;
    const speech = new SpeechSynthesisUtterance(question);
    speech.lang = speechLanguage(language);
    const selectedVoice = localStorage.getItem("interviewiq.voice");
    const voice = synth.getVoices?.().find(item =>
      item.voiceURI === selectedVoice &&
      item.lang.split(/[-_]/)[0].toLowerCase() === speech.lang.split("-")[0].toLowerCase()
    );
    if (voice) {
      speech.voice = voice;
      speech.lang = voice.lang;
    }
    speech.rate = Number(localStorage.getItem("interviewiq.rate")) || 0.9;
    speech.volume = Number(localStorage.getItem("interviewiq.volume") ?? "0.7");
    speech.onend = listen;
    speech.onerror = () => {
      if (active && !recognition) setPhase("Playback stopped. Select Speak now to answer.");
    };
    synth.speak(speech);
    return () => {
      active = false;
      window.clearTimeout(pending);
      speech.onend = null;
      speech.onerror = null;
      recognition?.abort();
      synth.cancel();
    };
  }, [question, language]);
  return <div>
    <p role="status">{phase}</p>
    <div className="actions">
      <button type="button" className="btn" onClick={() => interrupt.current()}>{resume ? "Continue speaking" : "Speak now"}</button>
      <button type="button" className="btn" onClick={exit}>Return to text</button>
    </div>
  </div>;
}
