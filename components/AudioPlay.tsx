"use client";

import { useEffect, useRef, useState } from "react";
import { audioUrl } from "@/lib/audio";

// Plays committed static clips (public/audio/*.mp3) in order. The transcript is
// always beside it; missing audio degrades to text-only, never an error.
export default function AudioPlay({
  clips,
  transcript,
  label = "Listen",
}: {
  clips: string[];
  transcript: string;
  label?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => {
    current.current?.pause();
  }, []);

  function stop() {
    current.current?.pause();
    current.current = null;
    setPlaying(false);
  }

  function playAt(i: number) {
    const el = new Audio(audioUrl(clips[i]));
    current.current = el;
    el.onended = () => {
      if (i + 1 < clips.length) playAt(i + 1);
      else stop();
    };
    el.onerror = () => {
      setFailed(true);
      stop();
    };
    el.play().catch(() => {
      setFailed(true);
      stop();
    });
  }

  function toggle() {
    if (playing) stop();
    else {
      setPlaying(true);
      playAt(0);
    }
  }

  if (clips.length === 0) return null;
  return (
    <span data-clips={clips.map(audioUrl).join(" ")}>
      {!failed && (
        <button
          type="button"
          onClick={toggle}
          className="btn btn-quiet inline-flex min-h-11 items-center"
          aria-pressed={playing}
        >
          {playing ? "⏸ Stop" : `🔊 ${label}`}
        </button>
      )}
      <details className="note mt-1">
        <summary className="cursor-pointer py-1">Read the script</summary>
        <p className="pb-1">{transcript}</p>
      </details>
    </span>
  );
}
