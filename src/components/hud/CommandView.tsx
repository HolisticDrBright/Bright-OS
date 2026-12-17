"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {quickBrief,readBrief} from "@/lib/jarvis";
import type { ViewCtx } from "./BrightOS";
import NeuralCanvas, { buildClusters } from "./NeuralCanvas";
import { DiffLines, HexAvatar, SectionLabel } from "./chrome";
import { C, F, chime } from "./theme";
import { deriveEngines, logStreak, tickerText, type DecisionVM } from "./derive";

type Orb = "idle" | "listening" | "speaking";
const PHASES = ["ANALYZING CONNECTIONS", "RANKING RELEVANCE", "SYNTHESIZING INSIGHTS", "PREPARING RESPONSE"];

interface ChatMsg {
  who: "you" | "os";
  text: string;
  id: number;
  meta?: string; // latency + cost line ("text 0.9s · total 3.2s · $0.0121")
  voiceMeta?: string; // "voice 1.4s" — patched in when the first audio starts
}

/** Strip HUD glyphs + the cost tag so text-to-speech reads clean prose. */
function stripForSpeech(raw: string): string {
  return raw
    .replace(/\[\$[\d.]+\]/g, "") // drop the cost tag
    .replace(/[*_#`>⌁◈▸✔✕◇⚑⤴●◉⚠⛔⚕]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export default function CommandView(ctx: ViewCtx) {
  const { hud, fleet, decisions, pendingCount, sound, showStamp, setSelAgent, goTab } = ctx;
  const [chat, setChat] = useState<ChatMsg[]>([
    { who: "os", text: "/brief for the rundown · /research <topic> queues Cowork · plain text can use metered API credits.", id: 0 },
  ]);
  const [cmdInput, setCmdInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [orb, setOrb] = useState<Orb>("idle");
  const [phase, setPhase] = useState(0);
  const [links, setLinks] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [anim, setAnim] = useState<Record<string, "approved" | "rejected">>({});
  const [speak, setSpeak] = useState(false);
  const [convo, setConvo] = useState(false); // conversation mode: auto re-listen after each reply
  const chatEndRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(1); // stable ids so streaming updates the right bubble
  const speakCountRef = useRef(0); // utterances still queued/speaking
  const pendingRef = useRef(""); // unspoken text buffered for sentence-chunked TTS
  const laneRef = useRef(""); // which brain lane the current reply came from
  const genRef = useRef(0); // bumped on every stop; invalidates queued speech
  const audioRef = useRef<HTMLAudioElement | null>(null); // reused player for the cloud voice
  const ttsChainRef = useRef<Promise<void>>(Promise.resolve()); // keeps cloud clips in order
  const ttsAbortRef = useRef(new AbortController()); // cancels in-flight TTS renders
  const voiceModeRef = useRef<"onyx" | "browser">("onyx"); // degrade to browser on failure
  const voiceWarnedRef = useRef(false); // warn once if the Jarvis voice is unavailable
  const convoRef = useRef(false); // mirror of `convo` for callbacks
  const thinkingRef = useRef(false); // mirror of `thinking` — gates mic resume
  const recRef = useRef<{ cancel: () => void } | null>(null); // active recognition session
  const interimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); // end-of-turn window
  const latencyRef = useRef<{ osId: number; t0: number; firstDelta: number; firstAudioDone: boolean } | null>(null);
  const resumeRef = useRef<() => void>(() => {}); // conversation-mode re-listen hook
  const browserVoiceRef = useRef<SpeechSynthesisVoice | null>(null); // best fallback voice available

  // Pick the best browser voice for the fallback path. Edge ships free NEURAL
  // British voices ("... Online (Natural) - English (United Kingdom)") that
  // sound worlds better than the robotic default the browser hands out.
  useEffect(() => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth) return;
    const score = (v: SpeechSynthesisVoice) => {
      const n = v.name.toLowerCase();
      let s = 0;
      if (/natural|neural|online/.test(n)) s += 8; // Edge neural tier
      if (/en[-_]gb/i.test(v.lang)) s += 4; // British
      if (/\b(ryan|thomas|guy|george|daniel|alfie|oliver)\b/.test(n)) s += 2; // male-leaning
      return s;
    };
    const resolve = () => {
      const voices = synth.getVoices().filter((v) => /^en/i.test(v.lang));
      browserVoiceRef.current = voices.length
        ? [...voices].sort((a, b) => score(b) - score(a))[0]
        : null;
    };
    resolve();
    synth.addEventListener?.("voiceschanged", resolve);
    return () => synth.removeEventListener?.("voiceschanged", resolve);
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      if (thinking || orb !== "idle") setPhase((p) => (p + 1) % 4);
    }, 700);
    return () => clearInterval(t);
  }, [thinking, orb]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat]);

  // remember the speak-aloud preference across reloads
  useEffect(() => {
    setSpeak(window.localStorage.getItem("brightos-speak") === "1");
  }, []);
  useEffect(() => {
    window.localStorage.setItem("brightos-speak", speak ? "1" : "0");
  }, [speak]);

  // TTS — read the reactor brain's replies aloud in the "Jarvis" voice.
  // Primary path streams MP3 from /api/tts (OpenAI onyx + butler persona) and
  // plays it PROGRESSIVELY via MediaSource — the first word is audible on the
  // first audio chunk, not after the whole clip renders. Clips are prefetched
  // in parallel while the previous one plays, so sentences run gap-free. If the
  // cloud voice is unavailable it degrades to the browser's speech synthesis.
  const finishUtterance = useCallback(() => {
    speakCountRef.current = Math.max(0, speakCountRef.current - 1);
    if (speakCountRef.current === 0) {
      setOrb((o) => (o === "speaking" ? "idle" : o));
      resumeRef.current(); // conversation mode: hand the mic back
    }
  }, []);

  const speakBrowser = useCallback(
    (clean: string) => {
      if (typeof window === "undefined" || !window.speechSynthesis) {
        finishUtterance();
        return;
      }
      const u = new SpeechSynthesisUtterance(clean);
      const v = browserVoiceRef.current;
      if (v) u.voice = v;
      // Neural voices sound best untouched; only nudge the legacy robots.
      const neural = v ? /natural|neural|online/i.test(v.name) : false;
      u.rate = neural ? 1.04 : 1.0;
      u.pitch = neural ? 1 : 0.9;
      const generation=genRef.current;
      u.onend = u.onerror = () => { if(generation===genRef.current)finishUtterance(); };
      window.speechSynthesis.speak(u);
    },
    [finishUtterance],
  );

  // Latency mark: when the first audio of a reply actually starts playing —
  // labelled with the engine that spoke, so "is it really onyx?" has an answer.
  const markFirstAudio = useCallback((engine?: string) => {
    const lat = latencyRef.current;
    if (!lat || lat.firstAudioDone) return;
    lat.firstAudioDone = true;
    const s = ((performance.now() - lat.t0) / 1000).toFixed(1);
    setChat((c) =>
      c.map((m) => (m.id === lat.osId ? { ...m, voiceMeta: `voice ${s}s${engine ? ` · ${engine}` : ""}` } : m)),
    );
  }, []);

  // Progressive playback: append MP3 chunks into a MediaSource buffer as they
  // arrive from /api/tts. Falls back to buffered-blob playback where
  // MediaSource can't take audio/mpeg. Always resolves (60s safety net) so the
  // clip chain can never wedge.
  const playStreamingAudio = useCallback(
    (res: Response) =>
      new Promise<void>((resolve) => {
        let el = audioRef.current;
        if (!el) {
          el = new Audio();
          audioRef.current = el;
        }
        let timer: ReturnType<typeof setTimeout> | null = null;
        const finish = () => {
          if (timer) clearTimeout(timer);
          timer = null;
          resolve();
        };
        timer = setTimeout(finish, 60_000);

        const MS = typeof window !== "undefined" ? window.MediaSource : undefined;
        if (!MS || !MS.isTypeSupported("audio/mpeg") || !res.body) {
          void res
            .blob()
            .then((b) => {
              const url = URL.createObjectURL(b);
              const done = () => {
                URL.revokeObjectURL(url);
                finish();
              };
              el.onended = done;
              el.onerror = done;
              el.src = url;
              void el.play().catch(done);
            })
            .catch(finish);
          return;
        }

        const ms = new MS();
        const url = URL.createObjectURL(ms);
        const done = () => {
          URL.revokeObjectURL(url);
          finish();
        };
        el.onended = done;
        el.onerror = done;
        ms.addEventListener(
          "sourceopen",
          () => {
            let sb: SourceBuffer;
            try {
              sb = ms.addSourceBuffer("audio/mpeg");
            } catch {
              done();
              return;
            }
            const reader = res.body!.getReader();
            const pump = async (): Promise<void> => {
              const { value, done: eof } = await reader.read();
              if (eof) {
                try {
                  if (ms.readyState === "open") ms.endOfStream();
                } catch {
                  /* already closed */
                }
                return;
              }
              await new Promise<void>((r) => {
                sb.addEventListener("updateend", () => r(), { once: true });
                sb.appendBuffer(value);
              });
              return pump();
            };
            pump().catch(() => {
              try {
                if (ms.readyState === "open") ms.endOfStream();
              } catch {
                /* already closed */
              }
            });
          },
          { once: true },
        );
        el.src = url;
        void el.play().catch(done);
      }),
    [],
  );

  const enqueueSpeech = useCallback(
    (raw: string) => {
      const clean = stripForSpeech(raw);
      if (!clean) return;
      speakCountRef.current += 1;
      setOrb("speaking");
      if (voiceModeRef.current === "browser") {
        speakBrowser(clean);
        return;
      }
      const myGen = genRef.current;
      // PREFETCH: start rendering this clip NOW, in parallel with whatever is
      // playing — kills the synthesis gap between sentences.
      const fetchP = fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: clean }),
        signal: ttsAbortRef.current.signal,
      }).catch(() => null);
      ttsChainRef.current = ttsChainRef.current.then(async () => {
        if (genRef.current !== myGen) return;
        const res = await fetchP;
        if (genRef.current !== myGen) return;
        if (res && res.ok) {
          markFirstAudio(res.headers.get("x-tts-model") ?? undefined);
          await playStreamingAudio(res);
          if(genRef.current===myGen) finishUtterance();
          return;
        }
        // Cloud voice unavailable — degrade to the browser voice and say
        // EXACTLY why, once, so a broken key/quota is diagnosable from chat.
        voiceModeRef.current = "browser";
        if (!voiceWarnedRef.current) {
          voiceWarnedRef.current = true;
          let reason = res ? `HTTP ${res.status}` : "network error";
          if (res) {
            try {
              const body = (await res.json()) as { error?: string; detail?: string };
              if (body.error) reason = `${res.status}: ${body.error}${body.detail ? ` — ${body.detail}` : ""}`;
            } catch {
              /* body wasn't JSON */
            }
          }
          const fallbackName = browserVoiceRef.current?.name ?? "system default voice";
          setChat((c) => [
            ...c,
            {
              who: "os",
              text: `⚠ Jarvis voice offline (${reason}). Falling back to the browser voice: ${fallbackName}. Fix: run npm run voice:check in PowerShell, or set ELEVENLABS_API_KEY / OPENAI_API_KEY in .env, restart npm run dev, then toggle 🔊 VOICE off and on to retry.`,
              id: idRef.current++,
            },
          ]);
        }
        if(genRef.current===myGen) speakBrowser(clean);
      });
    },
    [speakBrowser, playStreamingAudio, finishUtterance, markFirstAudio],
  );

  // Hard stop: cancel in-flight speech + renders, drop the queue, clear buffers.
  const resetSpeech = useCallback(() => {
    genRef.current += 1; // invalidate anything queued/in-flight
    ttsAbortRef.current.abort(); // cancel in-flight TTS renders
    ttsAbortRef.current = new AbortController();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    const el = audioRef.current;
    if (el) {
      try {
        el.pause();
      } catch {
        /* ignore */
      }
      el.removeAttribute("src");
    }
    ttsChainRef.current = Promise.resolve();
    speakCountRef.current = 0;
    pendingRef.current = "";
    setOrb((o) => (o === "speaking" ? "idle" : o));
  }, []);

  // Speak whole sentences as they stream; keep the trailing partial buffered.
  // On the final flush, speak whatever's left even without a terminator.
  const flushSentences = useCallback(
    (final: boolean) => {
      const buf = pendingRef.current;
      if (final) {
        if (buf.trim()) enqueueSpeech(buf);
        pendingRef.current = "";
        return;
      }
      const m = buf.match(/^[\s\S]*[.!?…]\s/); // up to the last sentence end followed by space
      if (!m) return;
      pendingRef.current = buf.slice(m[0].length);
      enqueueSpeech(m[0]);
    },
    [enqueueSpeech],
  );

  // Speak a whole (possibly long) reply, split into sentence groups so the
  // cloud voice starts fast and each request stays a sensible length.
  const speakChunked = useCallback(
    (raw: string) => {
      const clean = stripForSpeech(raw).slice(0, 2400); // spoken cap; full text stays on screen
      if (!clean) return;
      const parts = clean.match(/[^.!?…]+[.!?…]*\s*/g) ?? [clean];
      let buf = "";
      for (const p of parts) {
        if (buf && (buf + p).length > 480) {
          enqueueSpeech(buf);
          buf = p;
        } else {
          buf += p;
        }
      }
      if (buf.trim()) enqueueSpeech(buf);
    },
    [enqueueSpeech],
  );

  const sendCmd = useCallback(
    async (raw: string, via: "web" | "voice" = "web") => {
      const text = raw.trim();
      if (!text || thinkingRef.current) return;
      const youId = idRef.current++;
      const osId = idRef.current++;
      setChat((c) => [...c, { who: "you", text, id: youId }, { who: "os", text: "", id: osId }]);
      setCmdInput("");
      thinkingRef.current = true;
      setThinking(true);
      chime(sound, 740, 0.15);
      if (speak) resetSpeech();
      const generation=genRef.current;
      laneRef.current = "";
      latencyRef.current = { osId, t0: performance.now(), firstDelta: 0, firstAudioDone: false };
      let streamed = "";
      try {
        const brief=quickBrief(text);
        if(brief){
          const reply=await readBrief(brief);
          setChat(c=>c.map(m=>m.id===osId?{...m,text:reply,meta:"Jarvis · read-only"}:m));
          if(speak&&generation===genRef.current)speakChunked(reply);
          return;
        }
        const out = await hud.sendCommandStream(text, via, {
          onStatus: (_text, lane) => {
            if (lane) laneRef.current = lane;
          },
          onDelta: (delta) => {
            const lat = latencyRef.current;
            if (lat && !lat.firstDelta) lat.firstDelta = performance.now();
            streamed += delta;
            setChat((c) => c.map((m) => (m.id === osId ? { ...m, text: streamed } : m)));
            // The conversational lanes speak live, sentence by sentence; the act
            // lane speaks its final reply once so it never reads tool chatter.
            if (speak && generation===genRef.current && (laneRef.current === "chat" || laneRef.current === "bye")) {
              pendingRef.current += delta;
              flushSentences(false);
            }
          },
        });
        // Latency line: where the milliseconds went, per reply. This is the
        // before/after instrument — watch it drop as tiers land.
        const lat = latencyRef.current;
        const metaParts: string[] = [];
        if (out.timings?.classify_ms) metaParts.push(`route ${(out.timings.classify_ms / 1000).toFixed(1)}s`);
        if (lat?.firstDelta) metaParts.push(`text ${((lat.firstDelta - lat.t0) / 1000).toFixed(1)}s`);
        if (lat) metaParts.push(`total ${((performance.now() - lat.t0) / 1000).toFixed(1)}s`);
        if (out.cost_usd > 0) metaParts.push(`$${out.cost_usd.toFixed(4)}`);
        setChat((c) => c.map((m) => (m.id === osId ? { ...m, text: out.reply, meta: metaParts.join(" · ") } : m)));
        if (speak && generation===genRef.current) {
          if (laneRef.current === "chat" || laneRef.current === "bye") flushSentences(true);
          else speakChunked(out.reply);
        }
      } finally {
        thinkingRef.current = false;
        setThinking(false);
        // Conversation mode: if nothing is queued to speak, hand the mic back
        // now; otherwise finishUtterance resumes when the voice goes quiet.
        if (speakCountRef.current === 0) resumeRef.current();
      }
    },
    [hud, sound, speak, resetSpeech, flushSentences, speakChunked],
  );

  // ◉ mic — interim results with our own 850ms end-of-turn window, so the loop
  // stops waiting on the browser's slow endpointing. Shows the live transcript
  // in the input line while you talk.
  const startListening = useCallback(() => {
    if (recRef.current || thinkingRef.current) return;
    const w = window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike; SpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      convoRef.current = false;
      setConvo(false);
      setChat((c) => [...c, { who: "os", text: "Voice input isn't supported in this browser — use Edge or Chrome, or send a voice note to the Telegram bot.", id: idRef.current++ }]);
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = true; // live transcript + our own end-of-turn detection
    rec.continuous = false;
    let lastText = "";
    let finalSent = false;
    let cancelled = false;
    const clearStability = () => {
      if (interimTimerRef.current) clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    };
    const deliver = () => {
      if (finalSent || cancelled) return;
      finalSent = true;
      clearStability();
      recRef.current = null;
      setOrb((o) => (o === "listening" ? "idle" : o));
      setCmdInput("");
      if (lastText.trim()) void sendCmd(lastText.trim(), "voice");
    };
    recRef.current = {
      cancel: () => {
        cancelled = true;
        clearStability();
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
      },
    };
    setOrb("listening");
    rec.onresult = (e) => {
      let acc = "";
      let isFinal = false;
      for (let i = 0; i < e.results.length; i++) {
        acc += e.results[i][0]?.transcript ?? "";
        if (e.results[i].isFinal) isFinal = true;
      }
      lastText = acc;
      setCmdInput(acc); // live transcript while you speak
      clearStability();
      if (isFinal) {
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
        deliver();
        return;
      }
      // END-OF-TURN SHARPENING: interim text unchanged for 850ms → you're done
      // talking; stop waiting for the browser's endpointer.
      if (acc.trim()) {
        interimTimerRef.current = setTimeout(() => {
          try {
            rec.stop();
          } catch {
            /* ignore */
          }
          deliver();
        }, 850);
      }
    };
    rec.onerror = () => {
      clearStability();
      recRef.current = null;
      setOrb((o) => (o === "listening" ? "idle" : o));
    };
    rec.onend = () => {
      recRef.current = null;
      setOrb((o) => (o === "listening" ? "idle" : o));
      deliver(); // browser finalized without an isFinal result — use the stable interim
    };
    rec.start();
  }, [sendCmd]);

  // Conversation mode: after each reply finishes (spoken or not), re-open the
  // mic — unless the operator said goodbye, in which case the loop ends and
  // the OS does NOT take the last word.
  useEffect(() => {
    resumeRef.current = () => {
      if (!convoRef.current || thinkingRef.current || recRef.current) return;
      if (laneRef.current === "bye") {
        convoRef.current = false;
        setConvo(false);
        return;
      }
      startListening();
    };
  });

  // ◉ VOICE — toggles the conversation loop.
  const orbClick = useCallback(() => {
    chime(sound, 880, 0.18);
    if (recRef.current) {
      // listening → stop and leave conversation mode
      convoRef.current = false;
      setConvo(false);
      recRef.current.cancel();
      recRef.current = null;
      setOrb("idle");
      return;
    }
    if (orb === "speaking") {
      resetSpeech(); // interrupt the voice; conversation mode resumes listening
      return;
    }
    convoRef.current = true;
    setConvo(true);
    startListening();
  }, [orb, sound, resetSpeech, startListening]);

  const stopVoice=useCallback(()=>{
    convoRef.current=false;
    setConvo(false);
    recRef.current?.cancel();
    recRef.current=null;
    resetSpeech();
    setOrb("idle");
  },[resetSpeech]);
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")stopVoice()};
    window.addEventListener("keydown",escape);
    return ()=>{
      window.removeEventListener("keydown",escape);
      convoRef.current=false;
      recRef.current?.cancel();
      resetSpeech();
    };
  },[stopVoice]);

  const decide = useCallback(
    async (d: DecisionVM, action: "approve" | "reject" | "discuss") => {
      if (action === "discuss") {
        chime(sound, 660, 0.2);
        const saved=await hud.decide(d.id,"discuss");
        if(!saved.ok){showStamp("DISCUSSION UNCONFIRMED",C.red);return}
        setChat((c) => [
          ...c,
          { who: "you", text: `Discuss: ${d.title}`, id: idRef.current++ },
          { who: "os", text: `Thread open on "${d.title}" — context: ${d.impact_note ?? "no impact note"}. Tell me what to change; I'll capture it on the decision.`, id: idRef.current++ },
        ]);
        return;
      }
      if(!window.confirm("Confirm "+action+" · "+d.title+"?"))return;
      setAnim((a) => ({ ...a, [d.id]: action === "approve" ? "approved" : "rejected" }));
      chime(sound, action === "approve" ? 1046 : 320, 0.3);
      const res = await hud.decide(d.id, action);
      if (res.ok) {
        showStamp(action === "approve" ? "APPROVED ✓" : "REJECTED ✕", action === "approve" ? C.green : C.red);
      } else {
        showStamp("BLOCKED", C.red);
        setChat((c) => [...c, { who: "os", text: `⚠ decide failed: ${res.error}`, id: idRef.current++ }]);
      }
      setTimeout(() => setAnim((a) => { const { [d.id]: _drop, ...rest } = a; return rest; }), 600);
    },
    [hud, sound, showStamp],
  );

  const clusters = useMemo(() => {
    const named = hud.brands.slice(0, 6);
    const counts = named.map((b) => hud.tasks.filter((t) => t.brand_id === b.id).length);
    return buildClusters(named.map((b) => b.name), counts);
  }, [hud.brands, hud.tasks]);

  const engines = useMemo(() => deriveEngines(hud.brands), [hud.brands]);
  const lane = hud.metrics?.verification_lane;
  const lastPromotion = hud.memory?.promotions[0];
  const streak = logStreak(hud.memory);
  const memCount = (hud.memory?.log.length ?? 0) + (hud.memory?.promotions.length ?? 0);
  const capUsedPct = hud.metrics ? Math.min(100, Math.round((hud.metrics.burn_today_usd / Math.max(1, hud.metrics.daily_cap_usd)) * 100)) : 0;

  const orbStateColor = orb === "listening" ? C.arc : orb === "speaking" ? C.gold : thinking ? C.cyan : C.dim;
  const orbStateLabel =
    orb === "listening" ? "● BRIGHT OS LISTENING" : orb === "speaking" ? "◉ BRIGHT OS RESPONDING" : thinking ? "REACTOR BRAIN THINKING" : "NEURAL CORE — CLICK TO ENGAGE VOICE";
  const active = thinking || orb !== "idle";

  const visible = decisions.filter((d) => d.status === "pending");

  return (
    <div style={{ position: "relative", zIndex: 5, display: "grid", gridTemplateColumns: "290px 1fr 380px", gridTemplateRows: "1fr auto", gap: 12, padding: "12px 16px 14px", height: "calc(100vh - 92px)", animation: "fadeUp .5s ease-out both" }}>
      {/* LEFT RAIL — AGENT FLEET */}
      <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, paddingRight: 2 }}>
        <SectionLabel>AGENT FLEET · {fleet.length} UNITS</SectionLabel>
        {fleet.map((a) => (
          <div key={a.id} onClick={() => setSelAgent(a.id)} className="hud-panel hud-corners hud-hover" style={{ cursor: "pointer", padding: "11px 12px", overflow: "hidden" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <HexAvatar glyph={a.glyph} color={a.st.color} ringAnim={a.st.anim} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: F.orbitron, fontWeight: 700, fontSize: 11.5, color: C.bright, letterSpacing: ".06em" }}>{a.name}</div>
                <div style={{ fontFamily: F.rajdhani, fontWeight: 600, fontSize: 10, letterSpacing: ".14em", color: a.st.color }}>
                  {a.st.label} · {a.role}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 8, fontSize: 11, color: C.secondary, lineHeight: 1.45, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>▸ {a.currentTask}</div>
            <div style={{ marginTop: 8, display: "flex", gap: 10, fontFamily: F.mono, fontSize: 10 }}>
              <span style={{ color: C.gold }}>${a.costToday.toFixed(2)}</span>
              <span style={{ color: C.green }}>✓{a.done}</span>
              <span style={{ color: C.red }}>✗{a.failed}</span>
              {a.memories !== null && <span style={{ color: C.arc }}>◈ {a.memories} mem</span>}
            </div>
          </div>
        ))}
      </div>

      {/* CENTER — NEURAL COMMAND CORE */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, overflow: "hidden" }}>
        {/* ticker */}
        <div style={{ position: "relative", overflow: "hidden", height: 30, border: "1px solid rgba(0,212,255,.16)", borderRadius: 6, background: "rgba(10,20,35,.5)", display: "flex", alignItems: "center" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 110, display: "flex", alignItems: "center", paddingLeft: 10, background: "linear-gradient(90deg,#0A1423 60%,transparent)", zIndex: 2, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".2em", color: C.cyan }}>
            ⟢ LIVE FEED
          </div>
          <div style={{ display: "flex", whiteSpace: "nowrap", animation: "tickerMove 38s linear infinite", fontFamily: F.mono, fontSize: 11, color: C.secondary }}>
            <span style={{ paddingRight: 60 }}>{tickerText(hud.events)}</span>
            <span style={{ paddingRight: 60 }}>{tickerText(hud.events)}</span>
          </div>
        </div>

        {/* reactor */}
        <div className="hud-corners hud-corners-lg" style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "rgba(10,20,35,0.4)", backdropFilter: "blur(16px)", border: "1px solid rgba(0,212,255,.14)", borderRadius: 10, overflow: "hidden", minHeight: 280 }}>
          <div style={{ position: "absolute", top: 0, bottom: 0, width: "26%", left: "-35%", background: "linear-gradient(100deg,transparent,rgba(155,232,255,.05) 45%,rgba(155,232,255,.09) 50%,rgba(155,232,255,.05) 55%,transparent)", animation: "scanSweep 20s linear infinite", pointerEvents: "none" }} />
          <NeuralCanvas clusters={clusters} thinking={active} onClick={orbClick} onLinks={setLinks} />
          <div style={{ position: "absolute", top: 10, left: 14, zIndex: 3, fontFamily: F.mono, fontSize: 9.5, color: C.dim, pointerEvents: "none" }}>
            NEURAL VAULT · <span style={{ color: C.arc }}>{memCount.toLocaleString()} MEMORIES</span> · <span style={{ color: C.cyan }}>{links.toLocaleString()} LINKS</span>
          </div>
          <div style={{ position: "absolute", top: 10, right: 14, zIndex: 3, fontFamily: F.mono, fontSize: 9.5, color: C.dim, pointerEvents: "none" }}>
            DAILY CAP <span style={{ color: capUsedPct > 80 ? C.red : C.green }}>{hud.metrics?.measured_today?capUsedPct+"%":"—"}</span>
          </div>
          {clusters.map((co) => (
            <div key={co.name} style={{ position: "absolute", width: 148, left: co.side === "l" ? "2.5%" : "auto", right: co.side === "r" ? "2.5%" : "auto", top: `${co.fy * 100}%`, zIndex: 3, pointerEvents: "none", background: "rgba(8,16,28,.78)", backdropFilter: "blur(10px)", border: `1px solid rgba(${co.rgb},.45)`, borderRadius: 6, padding: "7px 10px", boxShadow: `0 0 14px rgba(${co.rgb},.18)` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 7, height: 7, borderRadius: 2, background: co.color, boxShadow: `0 0 6px ${co.color}` }} />
                <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10.5, letterSpacing: ".1em", color: C.bright, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{co.name}</div>
              </div>
              <div style={{ fontFamily: F.mono, fontSize: 9, color: co.color, marginTop: 3 }}>{co.count}</div>
            </div>
          ))}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 10, zIndex: 3, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, pointerEvents: "none" }}>
            <div style={{ fontFamily: F.orbitron, fontWeight: 700, fontSize: 13, letterSpacing: ".26em", color: orbStateColor, textShadow: `0 0 16px ${orbStateColor}`, transition: "color .4s" }}>{orbStateLabel}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 2, height: 16, opacity: active ? 1 : 0.25, transition: "opacity .4s" }}>
              {Array.from({ length: 44 }, (_, i) => (
                <div key={i} style={{ width: 2.5, height: 14, borderRadius: 1, background: [C.cyan, C.magenta, C.gold, C.green, C.violet][i % 5], transformOrigin: "center", animation: `waveBar ${(0.4 + (i % 7) * 0.09).toFixed(2)}s ease-in-out infinite`, animationDelay: `${(i * 0.03).toFixed(2)}s` }} />
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              {PHASES.map((label, i) => {
                const on = active && i === phase;
                return (
                  <div key={label} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 12px", border: `1px solid ${on ? "rgba(0,212,255,.7)" : "rgba(0,212,255,.14)"}`, borderRadius: 14, background: "rgba(8,16,28,.7)", fontFamily: F.rajdhani, fontWeight: 600, fontSize: 10, letterSpacing: ".12em", color: on ? C.arc : C.dim, transition: "all .3s", boxShadow: on ? "0 0 14px rgba(0,212,255,.45)" : "none" }}>
                    ◈ {label}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* command chat */}
        <div className="hud-panel hud-corners hud-corners-tl-only" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8, maxHeight: 220 }}>
          <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, maxHeight: 140 }}>
            {chat.slice(-60).map((m) => (
              <div key={m.id} style={{ alignSelf: m.who === "you" ? "flex-end" : "flex-start", maxWidth: "82%", padding: "7px 11px", borderRadius: 7, border: `1px solid ${m.who === "you" ? "rgba(255,184,77,.35)" : "rgba(0,212,255,.25)"}`, background: m.who === "you" ? "rgba(255,184,77,.07)" : "rgba(0,212,255,.06)", fontSize: 12, lineHeight: 1.5, color: "#D8EAF7", whiteSpace: "pre-wrap", animation: "fadeUp .3s ease-out both" }}>
                <span style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 9.5, letterSpacing: ".18em", color: m.who === "you" ? C.gold : C.cyan }}>
                  {m.who === "you" ? "DR. BRIGHT" : "BRIGHT OS"}
                </span>
                <br />
                {m.text || (m.who === "os" ? "▌" : "")}
                {(m.meta || m.voiceMeta) && (
                  <div style={{ marginTop: 5, fontFamily: F.mono, fontSize: 9, color: C.dim }}>
                    {[m.meta, m.voiceMeta].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
            ))}
            {thinking && (
              <div style={{ alignSelf: "flex-start", fontFamily: F.mono, fontSize: 11, color: C.cyan, animation: "ledBlink 1.2s ease-in-out infinite" }}>▌ reactor brain working…</div>
            )}
            <div ref={chatEndRef} />
          </div>
          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",fontFamily:F.rajdhani,fontSize:12,color:C.cyan}}>
            <strong>JARVIS</strong>
            {["Operations brief","Campaign check","Stop voice · Esc"].map((label,i)=><button key={label} type="button" disabled={i!==2&&(thinking||orb==="listening")} onClick={()=>i===2?stopVoice():void sendCmd(label)} style={{background:"transparent",color:i===2?C.body:C.cyan,border:"1px solid rgba(0,212,255,.35)",borderRadius:6,padding:"5px 9px",cursor:"pointer"}}>{label}</button>)}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontFamily: F.mono, color: C.cyan, fontSize: 13 }}>❯</span>
            <input
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void sendCmd(cmdInput);
              }}
              placeholder="Command your empire…  (/brief  /research <topic>  or plain text)"
              style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: C.bright, fontFamily: F.mono, fontSize: 12 }}
            />
            <div onClick={() => void sendCmd(cmdInput)} className="btn-cyan" style={{ cursor: "pointer", padding: "5px 14px", border: "1px solid rgba(0,212,255,.5)", borderRadius: 5, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".16em", color: C.cyan }}>
              EXEC
            </div>
            <div onClick={orbClick} className="btn-cyan" style={{ cursor: "pointer", padding: "5px 10px", border: `1px solid ${convo ? "rgba(155,232,255,.7)" : "rgba(0,212,255,.4)"}`, borderRadius: 5, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".14em", color: convo ? C.arc : C.cyan }} title="Conversation mode: keeps listening after each reply; say goodbye to end it">
              {convo ? "◉ CONVO ON" : "◉ VOICE"}
            </div>
            <div
              onClick={() => {
                const next = !speak;
                setSpeak(next);
                if (!next) {
                  resetSpeech();
                } else {
                  // Re-arm the cloud voice on every enable (e.g. after fixing
                  // the key) and let the greeting act as the live self-test.
                  voiceModeRef.current = "onyx";
                  voiceWarnedRef.current = false;
                  enqueueSpeech("Systems online, Doctor. Standing by.");
                }
              }}
              style={{ cursor: "pointer", padding: "5px 10px", border: `1px solid ${speak ? "rgba(61,245,166,.5)" : "rgba(94,122,147,.4)"}`, borderRadius: 5, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".14em", color: speak ? C.green : C.dim }}
              title="Read replies aloud in the Jarvis voice (OpenAI onyx; falls back to the browser voice if no key)"
            >
              {speak ? "🔊 VOICE ON" : "🔊 VOICE"}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT RAIL — DECISION QUEUE */}
      <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, paddingRight: 2 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "2px 2px 0" }}>
          <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".24em", color: C.gold }}>DECISION QUEUE</div>
          <div style={{ fontFamily: F.mono, fontSize: 10, color: C.dim }}>{pendingCount} PENDING · AGE SORT</div>
        </div>
        {visible.length === 0 && (
          <div style={{ border: "1px solid rgba(0,212,255,.25)", borderRadius: 10, background: C.panel, padding: "46px 20px", textAlign: "center" }}>
            <div style={{ width: 70, height: 70, margin: "0 auto 18px", borderRadius: "50%", background: "radial-gradient(circle,#9BE8FF 0%,rgba(0,212,255,.4) 60%,transparent 100%)", boxShadow: "0 0 40px rgba(0,212,255,.7)", animation: "breathe 3s ease-in-out infinite" }} />
            <div style={{ fontFamily: F.orbitron, fontWeight: 700, fontSize: 15, color: C.arc, letterSpacing: ".1em", textShadow: "0 0 16px rgba(0,212,255,.8)" }}>ALL CLEAR</div>
            <div style={{ fontFamily: F.rajdhani, fontWeight: 600, fontSize: 12, letterSpacing: ".22em", color: C.dim, marginTop: 6 }}>NOTHING NEEDS YOU</div>
          </div>
        )}
        {visible.map((d) => {
          const a = anim[d.id];
          return (
            <div
              key={d.id}
              className="hud-corners"
              style={{
                position: "relative",
                background: a ? (a === "approved" ? "rgba(61,245,166,.12)" : "rgba(255,77,109,.12)") : C.panel,
                backdropFilter: "blur(16px)",
                border: `1px solid ${a ? (a === "approved" ? C.green : C.red) : "rgba(0,212,255,.18)"}`,
                borderRadius: 8,
                padding: "11px 12px",
                transform: a ? `translateX(${a === "approved" ? 60 : -60}px)` : "none",
                opacity: a ? 0 : 1,
                transition: "transform .45s ease,opacity .45s ease,border-color .3s,background .3s",
                ["--corner-color" as string]: d.ageColorV,
              }}
            >
              <div style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
                <HexAvatar glyph={d.agentGlyph} color={d.agentColor} size={28} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 13, color: C.bright, lineHeight: 1.3 }}>{d.title}</div>
                  <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontFamily: F.mono, fontSize: 9, padding: "2px 6px", borderRadius: 3, border: "1px solid rgba(0,212,255,.3)", color: C.arc }}>{d.brandLabel}</span>
                    <span style={{ fontFamily: F.mono, fontSize: 9, padding: "2px 6px", borderRadius: 3, background: d.ageColorV, color: C.bg, fontWeight: 600 }}>{d.ageLabel}</span>
                    {d.medical && (
                      <span style={{ fontFamily: F.mono, fontSize: 9, padding: "2px 6px", borderRadius: 3, border: `1px solid ${C.red}`, color: C.red }}>⚕ HUMAN-ONLY</span>
                    )}
                  </div>
                </div>
              </div>
              {d.impact_note && <div style={{ marginTop: 8, fontFamily: F.mono, fontSize: 10.5, color: C.gold }}>⌁ {d.impact_note}</div>}
              {d.previewLines.length > 0 && (
                <>
                  <div onClick={() => setExpanded((x) => ({ ...x, [d.id]: !x[d.id] }))} className="hover-cyan" style={{ cursor: "pointer", marginTop: 7, fontFamily: F.rajdhani, fontWeight: 600, fontSize: 10.5, letterSpacing: ".14em", color: C.dim }}>
                    {expanded[d.id] ? "▾ HIDE PREVIEW" : "▸ PREVIEW DRAFT"}
                  </div>
                  {expanded[d.id] && (
                    <div style={{ marginTop: 7, padding: "9px 11px", border: "1px solid rgba(0,212,255,.14)", borderRadius: 6, background: "rgba(5,10,20,.7)", fontFamily: F.mono, lineHeight: 1.7 }}>
                      <DiffLines lines={d.previewLines} />
                    </div>
                  )}
                </>
              )}
              <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
                <div onClick={() => void decide(d, "approve")} className="btn-approve" style={{ cursor: "pointer", flex: 1.3, textAlign: "center", padding: "8px 0", border: "1px solid rgba(61,245,166,.5)", borderRadius: 6, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 12, letterSpacing: ".12em", color: C.green }}>
                  ✔ APPROVE
                </div>
                <div onClick={() => void decide(d, "reject")} className="btn-reject" style={{ cursor: "pointer", flex: 1, textAlign: "center", padding: "8px 0", border: "1px solid rgba(255,77,109,.5)", borderRadius: 6, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 12, letterSpacing: ".12em", color: C.red }}>
                  ✕ REJECT
                </div>
                <div onClick={() => void decide(d, "discuss")} className="btn-cyan" style={{ cursor: "pointer", flex: 1, textAlign: "center", padding: "8px 0", border: "1px solid rgba(0,212,255,.45)", borderRadius: 6, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 12, letterSpacing: ".12em", color: C.cyan }}>
                  ◇ DISCUSS
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* BOTTOM STRIP */}
      <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <div className="hud-corners" style={{ position: "relative", background: C.panel, backdropFilter: "blur(16px)", border: "1px solid rgba(255,184,77,.25)", borderRadius: 8, padding: "10px 14px", ["--corner-color" as string]: "rgba(255,184,77,.7)" }}>
          <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".22em", color: C.gold, marginBottom: 7 }}>REVENUE ENGINES · WTD</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {deriveEngines(hud.brands).length === 0 && <div style={{ fontFamily: F.mono, fontSize: 10, color: C.dim }}>no engine brands yet</div>}
            {engines.map((e) => (
              <div key={e.name}>
                <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 12, color: C.bright, letterSpacing: ".06em" }}>{e.name}</div>
                <div style={{ fontFamily: F.mono, fontSize: 12, marginTop: 3 }}>
                  <span style={{ color: C.gold, fontWeight: 600 }}>{e.in}</span> <span style={{ color: C.dim }}>in</span> · <span style={{ color: C.secondary }}>{e.out}</span> <span style={{ color: C.dim }}>out</span>
                </div>
                <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,.07)", marginTop: 5, overflow: "hidden" }}>
                  <div style={{ height: "100%", background: "linear-gradient(90deg,#FFB84D,#9BE8FF)", width: e.pct }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hud-panel hud-corners hud-corners-tl-only" style={{ padding: "10px 14px" }}>
          <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".22em", color: C.cyan, marginBottom: 7 }}>VERIFICATION LANE · CODEX</div>
          <div style={{ display: "flex", gap: 18, alignItems: "baseline" }}>
            <div>
              <div style={{ fontFamily: F.mono, fontSize: 20, fontWeight: 600, color: C.bright }}>{lane?.reported_done ?? 0}</div>
              <div style={{ fontFamily: F.rajdhani, fontSize: 10, letterSpacing: ".14em", color: C.dim }}>REPORTED DONE</div>
            </div>
            <div style={{ color: C.dim }}>▸</div>
            <div>
              <div style={{ fontFamily: F.mono, fontSize: 20, fontWeight: 600, color: C.green }}>{lane?.verified ?? 0}</div>
              <div style={{ fontFamily: F.rajdhani, fontSize: 10, letterSpacing: ".14em", color: C.dim }}>VERIFIED</div>
            </div>
            <div style={{ marginLeft: "auto", padding: "4px 9px", border: `1px solid ${(lane?.unverified_claims ?? 0) > 0 ? "rgba(255,77,109,.5)" : "rgba(61,245,166,.4)"}`, borderRadius: 5, fontFamily: F.mono, fontSize: 10, color: (lane?.unverified_claims ?? 0) > 0 ? C.red : C.green }}>
              ⚑ {lane?.unverified_claims ?? 0} UNVERIFIED CLAIMS
            </div>
          </div>
        </div>
        <div className="hud-panel hud-corners hud-corners-tl-only" style={{ padding: "10px 14px" }}>
          <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".22em", color: C.arc, marginBottom: 7 }}>MEMORY SPINE · BRIGHT OS</div>
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <div>
              <div style={{ fontFamily: F.mono, fontSize: 13, color: C.bright }}>{lastPromotion ? lastPromotion.promoted_at.slice(0, 10) : "—"}</div>
              <div style={{ fontFamily: F.rajdhani, fontSize: 10, letterSpacing: ".14em", color: C.dim }}>LAST PROMOTION</div>
            </div>
            <div>
              <div style={{ fontFamily: F.mono, fontSize: 13, color: C.green }}>{streak} DAYS</div>
              <div style={{ fontFamily: F.rajdhani, fontSize: 10, letterSpacing: ".14em", color: C.dim }}>LOG STREAK</div>
            </div>
            <div onClick={() => goTab("memory")} className="btn-arc" style={{ marginLeft: "auto", cursor: "pointer", padding: "6px 12px", border: "1px solid rgba(155,232,255,.5)", borderRadius: 5, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".14em", color: C.arc }}>
              ⤴ PROMOTE →
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
