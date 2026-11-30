const cues = {
  pickup: { from: 430, to: 680, duration: 0.045, volume: 0.055 },
  drop: { from: 820, to: 370, duration: 0.065, volume: 0.085 },
};

export function createBlockDragSounds() {
  let audio: AudioContext | undefined;

  function unlock() {
    if (typeof AudioContext === "undefined") return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") void audio.resume().catch(() => {});
    } catch {
      // Audio can be unavailable in a restricted browser context.
    }
  }

  function play(pickup: boolean) {
    if (!audio || audio.state !== "running") return;
    const cue = pickup ? cues.pickup : cues.drop;
    const start = audio.currentTime;
    const end = start + cue.duration;
    const tone = audio.createOscillator();
    const envelope = audio.createGain();

    tone.type = "triangle";
    tone.frequency.setValueAtTime(cue.from, start);
    tone.frequency.exponentialRampToValueAtTime(cue.to, end);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(cue.volume, start + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(envelope).connect(audio.destination);
    tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
    tone.start(start);
    tone.stop(end);
  }

  function dispose() {
    if (audio && audio.state !== "closed") void audio.close().catch(() => {});
    audio = undefined;
  }

  return { unlock, play, dispose };
}
