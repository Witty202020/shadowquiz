
"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Player = {
  id: string;
  nickname: string;
  avatar: string;
  score: number;
};

type RoomState = {
  status: "waiting" | "playing" | "finished";
  current_question: number;
};

type Question = {
  id: number;
  question_text: string;
  options: string[];
  question_number: number;
  started_at: string;
};

type AnswerResult = {
  accepted: boolean;
  correct: boolean;
  points: number;
};

type HintType = "5050" | "small" | "audience";

type HintUsage = {
  used_5050: boolean;
  used_small: boolean;
  used_audience: boolean;
};

type AudienceVote = {
  index: number;
  percent: number;
};

type QuestionProgress = {
  total: number;
  answered: number;
};

type QuestionResults = {
  question_id: number;
  correct_index: number;
  correct_answer: string;
  players: {
    id: string;
    nickname: string;
    avatar: string;
    answer_index: number | null;
    answer_text: string | null;
    is_correct: boolean | null;
  }[];
};

const COLORS = [
  "bg-gradient-to-br from-blue-500 via-blue-700 to-blue-950 border border-blue-300/40 hover:from-blue-400 hover:via-blue-600 hover:to-blue-900 shadow-[0_0_16px_rgba(30,120,255,0.18)]",
  "bg-gradient-to-br from-red-500 via-red-700 to-red-950 border border-red-300/40 hover:from-red-400 hover:via-red-600 hover:to-red-900 shadow-[0_0_16px_rgba(255,55,75,0.18)]",
  "bg-gradient-to-br from-blue-500 via-blue-700 to-blue-950 border border-blue-300/40 hover:from-blue-400 hover:via-blue-600 hover:to-blue-900 shadow-[0_0_16px_rgba(30,120,255,0.18)]",
  "bg-gradient-to-br from-red-500 via-red-700 to-red-950 border border-red-300/40 hover:from-red-400 hover:via-red-600 hover:to-red-900 shadow-[0_0_16px_rgba(255,55,75,0.18)]",
];

const CATEGORIES = [
  { id: "vseobecne", name: "Všeobecné znalosti", icon: "🧠", description: "Mix zajímavých otázek ze všech oblastí." },
  { id: "zemepis", name: "Zeměpis", icon: "🌍", description: "Země, města, příroda a svět kolem nás." },
  { id: "historie", name: "Historie", icon: "🏛️", description: "Události, osobnosti a důležité okamžiky." },
  { id: "veda", name: "Věda", icon: "🔬", description: "Objevy, technologie, vesmír a přírodní vědy." },
  { id: "sport", name: "Sport", icon: "⚽", description: "Sportovci, soutěže, pravidla a rekordy." },
  { id: "filmy", name: "Filmy a seriály", icon: "🎬", description: "Filmové hity, seriály a známé postavy." },
  { id: "hudba", name: "Hudba", icon: "🎵", description: "Interpreti, písně, alba a hudební historie." },
  { id: "poznavacka", name: "Poznávačka", icon: "🧩", description: "Poznávej filmové hlášky, texty písní, citáty, přísloví a rčení." },
  { id: "pohadky", name: "Pohádky", icon: "🧚", description: "Známé pohádky, princezny, kouzelné bytosti a pohádkové příběhy." },
  { id: "pro_mladsi_hrace", name: "Pro mladší hráče", icon: "🧸", description: "Jednodušší a zábavné otázky pro malé hráče." },
] as const;

type QuizScreen = "home" | "create" | "join" | "room";

type PublicRoom = {
  room_id: string;
  room_name: string;
  host_name: string;
  player_count: number;
  created_at: string;
};

export default function QuizApp({ screen, roomPinParam = "" }: { screen: QuizScreen; roomPinParam?: string }) {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(screen !== "room");
  const [roomPin, setRoomPin] = useState("");
  const [hostNickname, setHostNickname] = useState("");
  const [roomType, setRoomType] = useState<"public" | "private">("private");
  const [activeRoomType, setActiveRoomType] = useState<"public" | "private">("private");
  const [roomName, setRoomName] = useState("");
  const [gameMode, setGameMode] = useState<"quick" | "classic" | "marathon">("classic");
  const [questionLimit, setQuestionLimit] = useState(12);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [publicRoomsLoading, setPublicRoomsLoading] = useState(false);
  const [playerPin, setPlayerPin] = useState("");
  const [nickname, setNickname] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [hostPlayerId, setHostPlayerId] = useState("");

  const [players, setPlayers] = useState<Player[]>([]);
  const [myCategoryVote, setMyCategoryVote] = useState<string>("");
  const [voteStatus, setVoteStatus] = useState<{
    total_players: number;
    voted_players: number;
    all_voted: boolean;
    votes: { category: string; votes: number }[];
    vote_started: boolean;
    seconds_remaining: number;
    vote_finished: boolean;
    selected_category: string | null;
    started_at: string | null;
    ends_at: string | null;
  } | null>(null);
  const [voteLoading, setVoteLoading] = useState(false);
  const [voteClockNow, setVoteClockNow] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [joined, setJoined] = useState(false);

  const [gameStatus, setGameStatus] =
    useState<RoomState["status"]>("waiting");

  const [question, setQuestion] = useState<Question | null>(null);
  const [questionTransitioning, setQuestionTransitioning] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [answerResult, setAnswerResult] = useState<AnswerResult | null>(null);
  const [remaining, setRemaining] = useState(30);

  const [hintUsage, setHintUsage] = useState<HintUsage>({
    used_5050: false,
    used_small: false,
    used_audience: false,
  });
  const [hintLoading, setHintLoading] = useState<HintType | null>(null);
  const [hiddenAnswerIndices, setHiddenAnswerIndices] = useState<number[]>([]);
  const [smallHintText, setSmallHintText] = useState("");
  const [audienceVotes, setAudienceVotes] = useState<AudienceVote[]>([]);

  const [progress, setProgress] = useState<QuestionProgress>({
    total: 0,
    answered: 0,
  });
  const [questionResults, setQuestionResults] = useState<QuestionResults | null>(null);
  const advancingQuestionRef = useRef<number | null>(null);
  const autoStartingGameRef = useRef(false);

  // Herní identita se při přechodu mezi routami bezpečně předává v rámci stejné karty.
  useEffect(() => {
    if (screen !== "room" || !roomPinParam) return;

    try {
      const raw = window.sessionStorage.getItem("shadowquiz-session");
      if (!raw) throw new Error("Herní relace nebyla nalezena. Vrať se a připoj se znovu.");
      const saved = JSON.parse(raw) as {
        role?: "host" | "player";
        pin?: string;
        playerId?: string;
        nickname?: string;
        roomType?: "public" | "private";
      };

      if (saved.pin !== roomPinParam) {
        throw new Error("PIN v adrese neodpovídá uložené herní relaci.");
      }

      setActiveRoomType(saved.roomType === "public" ? "public" : "private");

      if (saved.role === "host" && saved.playerId) {
        setRoomPin(roomPinParam);
        setMyCategoryVote(window.sessionStorage.getItem(`shadowquiz-vote-${roomPinParam}-${saved.playerId}`) || "");
        setHostPlayerId(saved.playerId);
        setHostNickname(saved.nickname || "");
      } else if (saved.role === "player" && saved.playerId) {
        setPlayerPin(roomPinParam);
        setPlayerId(saved.playerId);
        setMyCategoryVote(window.sessionStorage.getItem(`shadowquiz-vote-${roomPinParam}-${saved.playerId}`) || "");
        setNickname(saved.nickname || "");
        setJoined(true);
      } else {
        throw new Error("Herní relace je neplatná. Připoj se prosím znovu.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Herní relaci se nepodařilo obnovit.");
    } finally {
      setSessionReady(true);
    }
  }, [screen, roomPinParam]);

  const isHost = Boolean(roomPin);
  const activePin = roomPin || (joined ? playerPin : "");
  const activePlayerId = isHost ? hostPlayerId : playerId;

  // Host heartbeat: the database can detect a closed tab or lost connection.
  useEffect(() => {
    if (screen !== "room" || !roomPin || !hostPlayerId) return;

    const sendHeartbeat = () => {
      void supabase.rpc("touch_room", {
        p_pin: roomPin,
        p_player_id: hostPlayerId,
      }).then(({ error }) => {
        if (error) console.error("Heartbeat místnosti:", error);
      });
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, 10000);

    // Refresh/closing the tab must not silently restore this host session.
    const clearHostSession = () => {
      window.sessionStorage.removeItem("shadowquiz-session");
    };
    window.addEventListener("pagehide", clearHostSession);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pagehide", clearHostSession);
    };
  }, [screen, roomPin, hostPlayerId]);

  const loadVoteStatus = useCallback(async (pin: string) => {
    const { data, error } = await supabase.rpc("get_category_vote_status", { p_pin: pin });
    if (error) {
      console.error("Hlasování kategorií:", error);
      return;
    }
    if (data) setVoteStatus(data as {
      total_players: number;
      voted_players: number;
      all_voted: boolean;
      votes: { category: string; votes: number }[];
      vote_started: boolean;
      seconds_remaining: number;
      vote_finished: boolean;
      selected_category: string | null;
      started_at: string | null;
      ends_at: string | null;
    });
  }, []);

  async function startCategoryVoting() {
    if (!roomPin || loading || voteStatus?.vote_started || voteStatus?.vote_finished) return;
    setLoading(true);
    setErrorMessage("");
    try {
      const { error } = await supabase.rpc("start_category_voting", { p_pin: roomPin });
      if (error) throw error;
      await loadVoteStatus(roomPin);
    } catch (error) {
      console.error("Spuštění hlasování:", error);
      setErrorMessage(error instanceof Error ? error.message : "Hlasování se nepodařilo spustit.");
    } finally {
      setLoading(false);
    }
  }

  async function voteCategory(category: string) {
    if (!activePin || !activePlayerId || voteLoading || gameStatus !== "waiting" || !voteStatus?.vote_started || voteStatus.vote_finished) return;
    setVoteLoading(true);
    setErrorMessage("");
    try {
      const { error } = await supabase.rpc("vote_category", {
        p_pin: activePin, p_player_id: activePlayerId, p_category: category,
      });
      if (error) throw error;
      setMyCategoryVote(category);
      window.sessionStorage.setItem(`shadowquiz-vote-${activePin}-${activePlayerId}`, category);
      await loadVoteStatus(activePin);
    } catch (error) {
      console.error("Hlasování:", error);
      setErrorMessage(error instanceof Error ? error.message : "Hlas se nepodařilo uložit.");
    } finally {
      setVoteLoading(false);
    }
  }

  function renderCategoryVoting() {
    const voted = voteStatus?.voted_players ?? 0;
    const total = voteStatus?.total_players ?? players.length;
    const percent = total > 0 ? Math.min(100, (voted / total) * 100) : 0;
    const counts = new Map((voteStatus?.votes ?? []).map((item) => [item.category, item.votes]));
    const started = Boolean(voteStatus?.vote_started);
    const finished = Boolean(voteStatus?.vote_finished);
    const winner = CATEGORIES.find((category) => category.id === voteStatus?.selected_category);

    return (
      <div className="sq-voting-panel mt-7 rounded-2xl border border-cyan-400/20 bg-black/35 p-5 text-left">
        <div className="sq-voting-header mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="sq-voting-title text-lg font-black">🎯 HLASOVÁNÍ O TÉMATU</h2>
          {started && !finished && (
            <span className="sq-voting-clock rounded-lg border border-cyan-300/30 bg-cyan-400/10 px-3 py-1 text-sm font-black text-cyan-200 tabular-nums">
              ZBÝVÁ {voteStatus?.seconds_remaining ?? 10} S
            </span>
          )}
          {started && <span className="text-sm font-black text-cyan-300 tabular-nums">{voted} / {total} HLASOVALO</span>}
        </div>

        {!started && !finished && (
          <div className="sq-voting-idle rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4">
            <p className="font-bold text-white">Místnost je připravena k hlasování.</p>
            <p className="mt-2 text-sm text-gray-400">
              {isHost
                ? "Až budou všichni hráči připojeni, spusť desetisekundové hlasování."
                : "Čekáme, až hostitel připojí ostatní hráče a spustí hlasování."}
            </p>
            {isHost && (
              <button type="button" onClick={startCategoryVoting} disabled={loading || players.length === 0}
                className="sq-route-submit sq-route-submit-blue mt-4">
                {loading ? "SPOUŠTÍM HLASOVÁNÍ…" : "🎯 SPUSTIT HLASOVÁNÍ · 10 SEKUND"}
              </button>
            )}
            {isHost && players.length === 0 && (
              <p className="mt-2 text-xs text-amber-200">Nejdříve se musí připojit alespoň jeden hráč. Hostitel je započítán mezi hráče.</p>
            )}
          </div>
        )}

        {started && !finished && (
          <>
            <p className="sq-voting-instructions mb-4 text-sm text-gray-400">Vyber jednu kategorii. Svůj hlas můžeš změnit, dokud nevyprší čas.</p>
            <div className="mb-5 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-cyan-400 transition-all duration-300" style={{ width: `${percent}%` }} />
            </div>
            <div className="sq-voting-grid grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CATEGORIES.map((category) => {
                const selected = myCategoryVote === category.id;
                const count = counts.get(category.id) ?? 0;
                return (
                  <button key={category.id} type="button" disabled={voteLoading || finished || (voteStatus?.seconds_remaining ?? 0) <= 0}
                    onClick={() => voteCategory(category.id)} aria-pressed={selected}
                    className={`sq-category-card ${selected ? "sq-category-selected" : ""} text-left`}>
                    <span className="text-3xl">{category.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-black text-base">{category.name}</span>
                      <span className="mt-1 block text-xs text-gray-400">{count} {count === 1 ? "hlas" : count >= 2 && count <= 4 ? "hlasy" : "hlasů"}</span>
                    </span>
                    <span className="sq-category-check">{selected ? "✓" : "+"}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-sm font-bold text-amber-200">Hlasování právě probíhá. Po odpočtu se výsledek vyhodnotí automaticky.</p>
          </>
        )}

        {finished && (
          <div className="sq-voting-result rounded-xl border border-green-400/30 bg-green-500/10 p-4">
            <p className="text-xs font-black tracking-widest text-green-200">VÍTĚZNÁ KATEGORIE</p>
            <p className="mt-2 text-2xl font-black text-white">{winner ? `${winner.icon} ${winner.name}` : "Kategorie byla vybrána"}</p>
            <div className="sq-voting-reveal mt-4 rounded-xl border border-cyan-300/20 bg-cyan-400/10 px-4 py-3 text-center">
              <p className="text-xs font-black tracking-widest text-cyan-200">SOUTĚŽ ZAČNE ZA</p>
              <p className="sq-voting-reveal-number mt-1 text-4xl font-black tabular-nums text-white">{voteRevealRemaining}</p>
              <p className="mt-1 text-sm text-gray-300">Připravte se, první otázka právě přichází!</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  const loadPlayers = useCallback(async (pin: string) => {
    const { data, error } = await supabase.rpc("get_room_players", {
      p_pin: pin,
    });

    if (error) {
      console.error("Hráči:", error);
      return;
    }

    setPlayers((data as Player[]) || []);
  }, []);

  const loadRoomState = useCallback(async (pin: string) => {
    const { data, error } = await supabase.rpc("get_room_state", {
      p_pin: pin,
    });

    if (error || !data) return;

    const state = data as RoomState;
    setGameStatus(state.status);

    const { data: limitData, error: limitError } = await supabase.rpc("get_room_question_limit", {
      p_pin: pin,
    });
    if (!limitError && typeof limitData === "number") {
      setQuestionLimit(limitData);
    }
  }, []);

  const loadQuestion = useCallback(async (pin: string) => {
    const { data, error } = await supabase.rpc("get_current_question", {
      p_pin: pin,
    });

    if (error) {
      console.error("Otázka:", error);
      return;
    }

    if (data) {
      setQuestion(data as Question);
    }
  }, []);

  const loadProgress = useCallback(async (pin: string) => {
    const { data, error } = await supabase.rpc("get_question_progress", {
      p_pin: pin,
    });

    if (error) {
      console.error("Počítání odpovědí:", error);
      return;
    }

    if (data) {
      setProgress(data as QuestionProgress);
    }
  }, []);

  const loadQuestionResults = useCallback(async (pin: string) => {
    const { data, error } = await supabase.rpc("get_question_results", {
      p_pin: pin,
    });

    if (error) {
      console.error("Výsledky otázky:", error);
      return;
    }

    if (data) {
      setQuestionResults(data as QuestionResults);
    }
  }, []);

  const loadHintUsage = useCallback(async (pin: string, currentPlayerId: string) => {
    const { data, error } = await supabase.rpc("get_quiz_hint_status", {
      p_pin: pin,
      p_player_id: currentPlayerId,
    });

    if (error) {
      console.error("Stav nápověd:", error);
      return;
    }

    if (data) {
      setHintUsage({
        used_5050: Boolean(data.used_5050),
        used_small: Boolean(data.used_small),
        used_audience: Boolean(data.used_audience),
      });
    }
  }, []);

  async function useHint(type: HintType) {
    if (
      !activePin ||
      !activePlayerId ||
      !question ||
      selectedAnswer !== null ||
      remaining <= 0 ||
      hintLoading ||
      loading
    ) return;

    setHintLoading(type);
    setErrorMessage("");

    try {
      const { data, error } = await supabase.rpc("use_quiz_hint", {
        p_pin: activePin,
        p_player_id: activePlayerId,
        p_hint_type: type,
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.message || "Nápovědu se nepodařilo použít.");
      }

      if (type === "5050") {
        const keep = Array.isArray(data.keep_indices)
          ? data.keep_indices.map((value: unknown) => Number(value))
          : [];
        if (keep.length !== 2 || keep.some((value: number) => !Number.isInteger(value))) {
          throw new Error("Server vrátil neplatný výsledek nápovědy 50 : 50.");
        }
        setHiddenAnswerIndices(
          question.options.map((_, index) => index).filter((index) => !keep.includes(index))
        );
        setHintUsage((current) => ({ ...current, used_5050: true }));
      } else if (type === "small") {
        setSmallHintText(String(data.hint || "Zkus si pečlivě porovnat všechny možnosti."));
        setHintUsage((current) => ({ ...current, used_small: true }));
      } else {
        const votes = Array.isArray(data.percentages)
          ? data.percentages.map((item: { index: number; percent: number }) => ({
              index: Number(item.index),
              percent: Number(item.percent),
            }))
          : [];
        if (votes.length !== question.options.length) {
          throw new Error("Server vrátil neplatné hlasování publika.");
        }
        setAudienceVotes(votes);
        setHintUsage((current) => ({ ...current, used_audience: true }));
      }
    } catch (error) {
      console.error("Použití nápovědy:", error);
      setErrorMessage(
        error instanceof Error ? error.message : "Nápovědu se nepodařilo použít."
      );
      await loadHintUsage(activePin, activePlayerId);
    } finally {
      setHintLoading(null);
    }
  }

  // Stav použitých nápověd se načítá z databáze, takže přežije obnovení stránky.
  useEffect(() => {
    if (!activePin || !activePlayerId || gameStatus !== "playing" || !question?.id) return;
    void loadHintUsage(activePin, activePlayerId);
  }, [activePin, activePlayerId, gameStatus, question?.id, loadHintUsage]);

  // Pravidelné načítání hráčů a stavu místnosti.
  useEffect(() => {
    if (!activePin) return;

    loadPlayers(activePin);
    loadRoomState(activePin);

    const interval = setInterval(() => {
      loadPlayers(activePin);
      loadRoomState(activePin);
    }, 1500);

    return () => clearInterval(interval);
  }, [activePin, loadPlayers, loadRoomState]);

  useEffect(() => {
    if (!activePin || gameStatus !== "waiting") return;
    loadVoteStatus(activePin);
    const interval = setInterval(() => loadVoteStatus(activePin), 500);
    return () => clearInterval(interval);
  }, [activePin, gameStatus, loadVoteStatus]);

  // Po vyhodnocení ponecháme všem hráčům společných 5 sekund na přípravu.
  // Odpočet vychází ze společného ends_at uloženého v databázi.
  useEffect(() => {
    if (!voteStatus?.vote_finished || !voteStatus.ends_at) return;
    const updateClock = () => setVoteClockNow(Date.now());
    updateClock();
    const interval = window.setInterval(updateClock, 200);
    return () => window.clearInterval(interval);
  }, [voteStatus?.vote_finished, voteStatus?.ends_at]);

  const voteRevealRemaining = voteStatus?.vote_finished && voteStatus.ends_at
    ? Math.max(0, Math.ceil((new Date(voteStatus.ends_at).getTime() + 5000 - voteClockNow) / 1000))
    : 0;

  // Načítání otázky a průběhu odpovídání.
  useEffect(() => {
    if (!activePin || gameStatus !== "playing") return;

    loadQuestion(activePin);
    loadProgress(activePin);
    loadQuestionResults(activePin);

    const interval = setInterval(() => {
      loadQuestion(activePin);
      loadProgress(activePin);
      loadQuestionResults(activePin);
    }, 1000);

    return () => clearInterval(interval);
  }, [
    activePin,
    gameStatus,
    loadQuestion,
    loadProgress,
    loadQuestionResults,
  ]);

  // Po příchodu nové otázky odemkneme odpovědi.
  useEffect(() => {
    if (!question?.id) return;

    setQuestionTransitioning(false);
    setSelectedAnswer(null);
    setAnswerResult(null);
    setQuestionResults(null);
    // Progress from the previous question must not trigger an early advance.
    setProgress({ total: 0, answered: 0 });
    setHiddenAnswerIndices([]);
    setSmallHintText("");
    setAudienceVotes([]);
    setErrorMessage("");
  }, [question?.id]);

  // Synchronizovaný časovač.
  useEffect(() => {
    if (!question?.started_at) return;

    const updateTimer = () => {
      const elapsed =
        (Date.now() - new Date(question.started_at).getTime()) / 1000;

      setRemaining(Math.max(0, Math.ceil(30 - elapsed)));
    };

    updateTimer();

    const interval = setInterval(updateTimer, 250);

    return () => clearInterval(interval);
  }, [question?.started_at]);

  // Hostitel automaticky přejde dál, jakmile všichni odpoví nebo vyprší 30 sekund.
  const everyoneAnswered =
    progress.total > 0 && progress.answered >= progress.total;

  const canAutoAdvance =
    isHost &&
    gameStatus === "playing" &&
    Boolean(question);

  // Přechod se spustí až ve chvíli, kdy jsou dostupné výsledky
  // a všichni odpověděli, nebo vypršel třicetisekundový limit.
  // Sledujeme výslednou podmínku, ne každou změnu odpočtu.
  const canAdvanceCurrentQuestion =
    Boolean(question) &&
    questionResults?.question_id === question?.id &&
    (everyoneAnswered || remaining <= 0);

  useEffect(() => {
    if (!canAutoAdvance || !question || !roomPin) return;

    // Výsledky ponecháme 4 sekundy viditelné a potom přejdeme dál.
    if (!canAdvanceCurrentQuestion) return;

    const questionId = question.id;
    if (advancingQuestionRef.current === questionId) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled || advancingQuestionRef.current === questionId) return;
      advancingQuestionRef.current = questionId;
      setLoading(true);
      setErrorMessage("");

      try {
        // Databáze je autoritativní. Pokud kvůli rozdílu hodin ještě vrátí
        // waiting, zkusíme znovu, dokud přechod nepotvrdí.
        type AdvanceQuestionResult = {
          success?: boolean;
          waiting?: boolean;
          finished?: boolean;
          question_number?: number;
        };

        let result: AdvanceQuestionResult | null = null;
        do {
          const { data, error } = await supabase.rpc("advance_question", {
            p_pin: roomPin,
          });
          if (error) throw error;
          result = data as AdvanceQuestionResult | null;

          if (result?.waiting && !cancelled) {
            await new Promise((resolve) => window.setTimeout(resolve, 1000));
          }
        } while (result?.waiting && !cancelled);

        if (cancelled) return;
        if (!result?.success) {
          throw new Error("Databáze nepotvrdila přechod na další otázku.");
        }

        // Keep the current question visible while the next one is fetched.
        // This avoids flashing an empty screen with only the back button visible.
        setQuestionTransitioning(true);
        setSelectedAnswer(null);
        setAnswerResult(null);
        setQuestionResults(null);
        setProgress({ total: 0, answered: 0 });

        await Promise.all([
          loadQuestion(roomPin),
          loadRoomState(roomPin),
          loadPlayers(roomPin),
        ]);
      } catch (error) {
        console.error("Automatický přechod:", error);
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Nepodařilo se automaticky přejít na další otázku."
          );
          advancingQuestionRef.current = null;
          setQuestionTransitioning(false);
        }
      } finally {
        // Always release the UI lock, even if this effect is cleaned up
        // because the newly loaded question changed its dependencies.
        setLoading(false);
      }
    }, 4000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    canAutoAdvance,
    canAdvanceCurrentQuestion,
    question?.id,
    roomPin,
    loadRoomState,
    loadPlayers,
    loadQuestion,
  ]);

  async function createRoom() {
    if (loading) return;

    if (hostNickname.trim().length < 2) {
      setErrorMessage("Jméno musí mít alespoň 2 znaky.");
      return;
    }

    if (hostNickname.trim().length > 20) {
      setErrorMessage("Jméno může mít maximálně 20 znaků.");
      return;
    }

    setLoading(true);
    setErrorMessage("");

    try {
      const { data, error } = await supabase.rpc("create_room", {
        p_category: "vseobecne",
        p_room_type: roomType,
        p_room_name: roomType === "public" ? roomName.trim() : null,
        p_game_mode: gameMode,
      });
      if (error) throw error;

      const pin = data as string;

      const { data: host, error: hostError } = await supabase.rpc(
        "join_room",
        {
          p_pin: pin,
          p_nickname: hostNickname.trim(),
        }
      );

      if (hostError) throw hostError;
      if (!host?.id) throw new Error("Nepodařilo se přidat hostitele.");

      window.sessionStorage.setItem("shadowquiz-session", JSON.stringify({
        role: "host",
        pin,
        roomType,
        gameMode,
        questionLimit: gameMode === "quick" ? 5 : gameMode === "classic" ? 12 : 20,
        playerId: host.id,
        nickname: hostNickname.trim(),
      }));
      router.push(`/room/${pin}`);
    } catch (error) {
      console.error(error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Místnost se nepodařilo vytvořit."
      );
    } finally {
      setLoading(false);
    }
  }

  const loadPublicRooms = useCallback(async () => {
    setPublicRoomsLoading(true);
    try {
      const { data, error } = await supabase.rpc("get_public_rooms");
      if (error) throw error;
      setPublicRooms((data || []) as PublicRoom[]);
    } catch (error) {
      console.error("Veřejné místnosti:", error);
      setErrorMessage(error instanceof Error ? error.message : "Veřejné místnosti se nepodařilo načíst.");
    } finally {
      setPublicRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (screen !== "join") return;
    void loadPublicRooms();
    const interval = window.setInterval(() => void loadPublicRooms(), 10000);
    return () => window.clearInterval(interval);
  }, [screen, loadPublicRooms]);

  async function joinPublicRoom(room: PublicRoom) {
    if (loading) return;
    if (nickname.trim().length < 2 || nickname.trim().length > 20) {
      setErrorMessage("Přezdívka musí mít 2 až 20 znaků.");
      return;
    }
    setLoading(true);
    setErrorMessage("");
    try {
      const { data, error } = await supabase.rpc("join_public_room", {
        p_room_id: room.room_id,
        p_nickname: nickname.trim(),
      });
      if (error) throw error;
      if (!data?.id || !data?.pin) throw new Error("Nepodařilo se připojit k veřejné místnosti.");
      const pin = String(data.pin);
      window.sessionStorage.setItem("shadowquiz-session", JSON.stringify({
        role: "player",
        pin,
        roomType: "public",
        playerId: data.id,
        nickname: nickname.trim(),
      }));
      router.push(`/room/${pin}`);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : "Připojení do veřejné místnosti se nezdařilo.");
      void loadPublicRooms();
    } finally {
      setLoading(false);
    }
  }

  async function joinRoom() {
    if (loading) return;

    if (playerPin.length !== 6) {
      setErrorMessage("Zadej šestimístný PIN.");
      return;
    }

    if (nickname.trim().length < 2) {
      setErrorMessage("Přezdívka musí mít alespoň 2 znaky.");
      return;
    }

    setLoading(true);
    setErrorMessage("");

    try {
      const { data, error } = await supabase.rpc("join_room", {
        p_pin: playerPin,
        p_nickname: nickname.trim(),
      });

      if (error) throw error;
      if (!data?.id) throw new Error("Nepodařilo se připojit.");

      window.sessionStorage.setItem("shadowquiz-session", JSON.stringify({
        role: "player",
        pin: playerPin,
        roomType: "private",
        playerId: data.id,
        nickname: nickname.trim(),
      }));
      router.push(`/room/${playerPin}`);
    } catch (error) {
      console.error(error);
      setErrorMessage(
        error instanceof Error ? error.message : "Připojení se nezdařilo."
      );
    } finally {
      setLoading(false);
    }
  }

  async function startGame() {
    if (!roomPin || loading || autoStartingGameRef.current) return;

    autoStartingGameRef.current = true;
    setLoading(true);
    setErrorMessage("");

    try {
      const { data, error } = await supabase.rpc("start_game", {
        p_pin: roomPin,
      });

      if (error) throw error;
      if (!data) throw new Error("Soutěž se nepodařilo spustit.");

      await loadRoomState(roomPin);
      await loadQuestion(roomPin);
      await loadProgress(roomPin);
    } catch (error) {
      console.error(error);
      setErrorMessage(
        error instanceof Error ? error.message : "Chyba při spuštění soutěže."
      );
      // Umožní opakovaný pokus, pokud se RPC nepodařilo kvůli přechodné chybě.
      autoStartingGameRef.current = false;
    } finally {
      setLoading(false);
    }
  }

  // Jakmile databáze potvrdí konec hlasování, hostitel automaticky spustí hru.
  // Ostatní hráči start_game nevolají; pouze sledují změnu stavu místnosti.
  useEffect(() => {
    if (
      !isHost ||
      !roomPin ||
      gameStatus !== "waiting" ||
      !voteStatus?.vote_finished ||
      voteRevealRemaining > 0 ||
      autoStartingGameRef.current
    ) {
      return;
    }

    void startGame();
  }, [isHost, roomPin, gameStatus, voteStatus?.vote_finished, voteRevealRemaining]);

  async function submitAnswer(index: number) {
    const currentPlayerId = isHost ? hostPlayerId : playerId;
    const currentPin = isHost ? roomPin : playerPin;

    if (
      !currentPlayerId ||
      !currentPin ||
      !question ||
      selectedAnswer !== null ||
      remaining <= 0 ||
      loading
    ) {
      return;
    }

    setSelectedAnswer(index);
    setLoading(true);
    setErrorMessage("");

    try {
      const { data, error } = await supabase.rpc("submit_answer", {
        p_pin: currentPin,
        p_player_id: currentPlayerId,
        p_answer_index: index,
      });

      if (error) throw error;

      const result = data as AnswerResult;

      if (!result.accepted) {
        throw new Error("Na tuto otázku už bylo odpovězeno.");
      }

      setAnswerResult(result);

      await loadPlayers(currentPin);
      await loadProgress(currentPin);
    } catch (error) {
      console.error(error);
      setSelectedAnswer(null);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Odpověď se nepodařila odeslat."
      );
    } finally {
      setLoading(false);
    }
  }

  async function backToHome() {
    // Nejdřív uvolníme hráče v databázi. Hostitelův odchod ukončí celou místnost.
    const leavingPin = roomPin || (joined ? playerPin : "");
    const leavingPlayerId = roomPin ? hostPlayerId : (joined ? playerId : "");

    if (leavingPin && leavingPlayerId) {
      try {
        const { error } = await supabase.rpc("leave_room", {
          p_pin: leavingPin,
          p_player_id: leavingPlayerId,
        });
        if (error) throw error;
      } catch (error) {
        console.error("Odchod z místnosti:", error);
        setErrorMessage("Odchod z místnosti se nepodařil. Zkus to prosím znovu.");
        return;
      }
    }

    window.sessionStorage.removeItem("shadowquiz-session");
    setRoomPin("");
    setHostNickname("");
    setPlayerPin("");
    setNickname("");
    setPlayerId("");
    setHostPlayerId("");
    setPlayers([]);
    setMyCategoryVote("");
    setVoteStatus(null);
    setJoined(false);
    setGameStatus("waiting");
    setQuestion(null);
    setSelectedAnswer(null);
    setAnswerResult(null);
    setQuestionResults(null);
    setProgress({ total: 0, answered: 0 });
    setErrorMessage("");
    router.push("/");
  }

  function renderQuestion() {
    if (!question) {
      return (
        <div className="mt-8 rounded-2xl bg-white/5 p-8">
          <div className="text-5xl animate-pulse">🎯</div>
          <p className="text-gray-400 mt-4">Načítám otázku...</p>
        </div>
      );
    }

    const everyoneAnswered =
      progress.total > 0 && progress.answered >= progress.total;
    const activePlayerId = isHost ? hostPlayerId : playerId;
    const myQuestionResult = questionResults?.question_id === question.id
      ? questionResults.players.find((player) => player.id === activePlayerId)
      : undefined;
    const resolvedCorrect = answerResult?.correct ?? myQuestionResult?.is_correct ?? null;
    const showAnswerFeedback =
      Boolean(answerResult) ||
      Boolean(myQuestionResult && myQuestionResult.answer_index !== null) ||
      (remaining === 0 && questionResults?.question_id === question.id);

    return (
      <div className="sq-live-question relative mt-8 overflow-hidden rounded-2xl border border-cyan-400/30 bg-white/5 p-5 md:p-8">
        <div className="sq-question-main-row">
          <div className="sq-question-timer-side">
          <div
            className={`sq-timer-ring ${remaining <= 5 ? "sq-timer-danger" : ""}`}
            role="timer"
            aria-label={`Zbývá ${remaining} sekund`}
          >
            <svg className="sq-timer-ring-svg" viewBox="0 0 120 120" aria-hidden="true">
              <circle className="sq-timer-ring-track" cx="60" cy="60" r="51" />
              <circle
                className="sq-timer-ring-progress"
                cx="60"
                cy="60"
                r="51"
                style={{
                  strokeDasharray: 320.44,
                  strokeDashoffset: 320.44 * (1 - Math.max(0, Math.min(30, remaining)) / 30),
                }}
              />
            </svg>
            <div className="sq-timer-ring-content">
              <span className="sq-timer-ring-caption">ČAS</span>
              <strong className="sq-timer-ring-value">{String(Math.floor(remaining / 60)).padStart(2, "0")}:{String(remaining % 60).padStart(2, "0")}</strong>
              <span className="sq-timer-ring-unit">SEKUND</span>
            </div>
          </div>
          </div>

          <h2 className="sq-live-question-title">
            {question.question_text}
          </h2>

          <div className="sq-question-count-side">
          <div className="sq-question-count">
            <span className="sq-hud-kicker">OTÁZKA</span>
            <strong>{question.question_number}<i>/</i>{questionLimit}</strong>
          </div>
          </div>
        </div>

        <div className={`sq-live-status ${selectedAnswer !== null ? "is-answered" : ""}`}>
          <span className="sq-live-status-indicator" aria-hidden="true" />
          {selectedAnswer !== null ? "ODPOVĚĎ ULOŽENA · ČEKÁME NA VYHODNOCENÍ" : "VYBER SVOU ODPOVĚĎ"}
        </div>

        <div className="sq-answer-progress" aria-live="polite">
          <div className="sq-answer-progress-copy">
            <span className="sq-answer-progress-label">ODPOVĚDĚLO</span>
            <strong>{progress.answered} <i>/</i> {progress.total || players.length}</strong>
          </div>
          <div className="sq-answer-progress-track" aria-hidden="true">
            <span style={{ width: `${Math.min(100, ((progress.answered || 0) / Math.max(1, progress.total || players.length)) * 100)}%` }} />
          </div>
        </div>

        <section className="sq-hints-panel" aria-label="Herní nápovědy">
          <div className="sq-hint-cards-grid">
            {([
              { type: "5050" as const, icon: "½", title: "50 : 50", desc: "Zůstanou dvě možnosti. Jedna je správná.", color: "#22d3ee", bg: "rgba(8,145,178,.13)", border: "rgba(34,211,238,.32)", used: hintUsage.used_5050, busy: "AKTIVUJI…" },
              { type: "small" as const, icon: "💡", title: "Malá nápověda", desc: "Dostaneš drobnou radu, která tě navede.", color: "#fbbf24", bg: "rgba(180,83,9,.13)", border: "rgba(251,191,36,.32)", used: hintUsage.used_small, busy: "PŘIPRAVUJI…" },
              { type: "audience" as const, icon: "👥", title: "Hlasování publika", desc: "Zjisti, kterou odpověď diváci tipují nejčastěji.", color: "#c4b5fd", bg: "rgba(109,40,217,.16)", border: "rgba(196,181,253,.32)", used: hintUsage.used_audience, busy: "HLASUJE SE…" },
            ]).map((hint) => {
              const disabled = Boolean(hint.used) || hintLoading !== null || selectedAnswer !== null || remaining <= 0 || loading;
              return (
                <button
                  key={hint.type}
                  type="button"
                  onClick={() => useHint(hint.type)}
                  disabled={disabled}
                  title={`${hint.title}${hint.used ? " – již použito" : ""}`}
                  aria-label={`${hint.title}${hint.used ? " – již použito" : hintLoading === hint.type ? " – aktivuje se" : ""}`}
                  className={`sq-hint-icon-button ${hint.used ? "is-used" : ""}`}
                  style={{
                    borderColor: hint.border,
                    background: `linear-gradient(145deg, ${hint.bg}, rgba(8,13,27,.96))`,
                    color: hint.color,
                    opacity: disabled ? .48 : 1,
                  }}
                >
                  <span className="sq-hint-icon-symbol" aria-hidden="true">{hint.icon}</span>
                  <span className="sq-hint-used-indicator" aria-hidden="true">{hint.used ? "✓" : hintLoading === hint.type ? "…" : ""}</span>
                </button>
              );
            })}
          </div>
        </section>

        {smallHintText && (
          <section
            aria-live="polite"
            style={{
              marginTop: 22,
              overflow: "hidden",
              borderRadius: 20,
              border: "1px solid rgba(251,191,36,.34)",
              background: "radial-gradient(ellipse at 100% 0%,rgba(245,158,11,.16),transparent 42%),linear-gradient(145deg,#211a0d 0%,#111522 48%,#080d19 100%)",
              boxShadow: "0 18px 48px rgba(0,0,0,.32),0 0 24px rgba(245,158,11,.07)",
              textAlign: "left",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 13, padding: "17px 20px", borderBottom: "1px solid rgba(251,191,36,.16)", background: "linear-gradient(90deg,rgba(245,158,11,.12),rgba(15,23,42,.12))" }}>
              <div style={{ display: "grid", placeItems: "center", width: 46, height: 46, flex: "0 0 46px", borderRadius: 14, border: "1px solid rgba(253,230,138,.3)", background: "rgba(245,158,11,.13)", fontSize: 23, boxShadow: "0 0 22px rgba(245,158,11,.1)" }}>🧩</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: "#fbbf24", fontSize: 10, fontWeight: 950, letterSpacing: ".23em" }}>SHADOWQUIZ · TAJNÉ VODÍTKO</div>
                <h3 style={{ margin: "4px 0 0", color: "#fff7e6", fontSize: 18, lineHeight: 1.2, fontWeight: 950, letterSpacing: ".035em" }}>NAPOVÍME TI, NEPROZRADÍME</h3>
              </div>
              <span style={{ marginLeft: "auto", padding: "6px 9px", borderRadius: 999, border: "1px solid rgba(251,191,36,.2)", background: "rgba(245,158,11,.08)", color: "#fcd34d", fontSize: 9, fontWeight: 900, letterSpacing: ".1em", whiteSpace: "nowrap" }}>NÁPOVĚDA</span>
            </div>
            <div style={{ padding: "19px 21px 20px" }}>
              <div style={{ color: "#d6a84d", fontSize: 9, fontWeight: 950, letterSpacing: ".2em" }}>ZAMĚŘ SE NA TUTO STOPU</div>
              <p style={{ margin: "9px 0 0", color: "#fff8e8", fontSize: 15, lineHeight: 1.7, fontWeight: 650 }}>{smallHintText}</p>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 16, paddingTop: 13, borderTop: "1px solid rgba(251,191,36,.13)", color: "#c5b99d", fontSize: 11, lineHeight: 1.5 }}>
                <span style={{ color: "#fbbf24", fontSize: 14 }}>✦</span>
                <span>Využij vodítko a zkus si správnou odpověď odvodit.</span>
              </div>
            </div>
          </section>
        )}

        {audienceVotes.length > 0 && (
          <section
            aria-live="polite"
            style={{
              marginTop: 24,
              padding: 0,
              overflow: "hidden",
              borderRadius: 22,
              border: "1px solid rgba(167,139,250,.34)",
              background: "radial-gradient(ellipse at 85% 0%, rgba(124,58,237,.22), transparent 42%), linear-gradient(145deg,#10152b 0%,#080d1c 58%,#090b16 100%)",
              boxShadow: "0 22px 65px rgba(0,0,0,.42), 0 0 28px rgba(139,92,246,.08)",
              textAlign: "left",
            }}
          >
            <div style={{ padding: "20px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, borderBottom: "1px solid rgba(196,181,253,.13)", background: "linear-gradient(90deg,rgba(124,58,237,.18),rgba(15,23,42,.1))" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
                <div style={{ width: 48, height: 48, flex: "0 0 48px", display: "grid", placeItems: "center", borderRadius: 15, background: "linear-gradient(145deg,rgba(167,139,250,.28),rgba(76,29,149,.18))", border: "1px solid rgba(196,181,253,.35)", fontSize: 24, boxShadow: "0 0 22px rgba(167,139,250,.13)" }}>👥</div>
                <div>
                  <div style={{ color: "#c4b5fd", fontSize: 10, fontWeight: 900, letterSpacing: ".22em" }}>SHADOWQUIZ · SPECIÁLNÍ NÁPOVĚDA</div>
                  <h3 style={{ margin: "4px 0 0", color: "#fff", fontSize: 19, lineHeight: 1.2, fontWeight: 950, letterSpacing: ".04em" }}>HLASOVÁNÍ PUBLIKA</h3>
                  <p style={{ margin: "5px 0 0", color: "#a5b4cc", fontSize: 12 }}>Jak by podle diváků měla znít správná odpověď?</p>
                </div>
              </div>
              <div style={{ display: "none", padding: "7px 10px", borderRadius: 999, border: "1px solid rgba(196,181,253,.25)", color: "#ddd6fe", fontSize: 9, fontWeight: 900, letterSpacing: ".12em" }} className="sm:block">VÝSLEDEK PUBLIKA</div>
            </div>

            <div style={{ padding: "20px 22px 22px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 17 }}>
                <div>
                  <div style={{ color: "#8995ad", fontSize: 10, fontWeight: 900, letterSpacing: ".2em" }}>ROZDĚLENÍ HLASŮ</div>
                  <div style={{ marginTop: 4, color: "#e5e7eb", fontSize: 14, fontWeight: 750 }}>Co tipují virtuální diváci</div>
                </div>
                <div style={{ padding: "8px 12px", borderRadius: 12, border: "1px solid rgba(196,181,253,.2)", background: "rgba(139,92,246,.12)", textAlign: "center" }}>
                  <div style={{ color: "#ddd6fe", fontSize: 17, lineHeight: 1, fontWeight: 950 }}>100 %</div>
                  <div style={{ marginTop: 4, color: "#a78bfa", fontSize: 8, fontWeight: 900, letterSpacing: ".14em" }}>ROZDĚLENÝCH HLASŮ</div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 11 }}>
                {[...audienceVotes].sort((a, b) => b.percent - a.percent).map((vote, rank) => (
                  <div
                    key={vote.index}
                    style={{
                      padding: "13px 14px",
                      borderRadius: 14,
                      border: rank === 0 ? "1px solid rgba(196,181,253,.38)" : "1px solid rgba(148,163,184,.13)",
                      background: rank === 0 ? "linear-gradient(100deg,rgba(124,58,237,.19),rgba(30,27,75,.48))" : "rgba(15,23,42,.68)",
                      boxShadow: rank === 0 ? "inset 3px 0 0 #a78bfa, 0 8px 22px rgba(76,29,149,.12)" : "inset 3px 0 0 rgba(148,163,184,.2)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 9 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <span style={{ display: "grid", placeItems: "center", width: 29, height: 29, flex: "0 0 29px", borderRadius: 9, color: rank === 0 ? "#ede9fe" : "#cbd5e1", background: rank === 0 ? "rgba(167,139,250,.2)" : "rgba(148,163,184,.1)", border: "1px solid rgba(255,255,255,.09)", fontSize: 11, fontWeight: 950 }}>{String.fromCharCode(65 + vote.index)}</span>
                        <span style={{ color: "#f8fafc", fontSize: 14, lineHeight: 1.3, fontWeight: 800, overflowWrap: "anywhere" }}>{question.options[vote.index]}</span>
                        {rank === 0 && <span style={{ display: "none", padding: "4px 7px", borderRadius: 999, background: "rgba(167,139,250,.15)", color: "#ddd6fe", fontSize: 8, fontWeight: 900, whiteSpace: "nowrap" }} className="sm:inline">NEJVÍCE HLASŮ</span>}
                      </div>
                      <span style={{ flex: "0 0 auto", color: rank === 0 ? "#ddd6fe" : "#cbd5e1", fontSize: 18, fontWeight: 950, fontVariantNumeric: "tabular-nums" }}>{vote.percent}%</span>
                    </div>
                    <div style={{ width: "100%", height: 11, overflow: "hidden", borderRadius: 999, background: "rgba(2,6,23,.9)", border: "1px solid rgba(255,255,255,.06)", boxShadow: "inset 0 2px 4px rgba(0,0,0,.35)" }}>
                      <div style={{
                        width: `${Math.max(0, Math.min(100, vote.percent))}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: rank === 0 ? "linear-gradient(90deg,#6d28d9,#a855f7,#ddd6fe)" : "linear-gradient(90deg,#475569,#94a3b8)",
                        boxShadow: rank === 0 ? "0 0 14px rgba(196,181,253,.45)" : "none",
                        transition: "width .8s cubic-bezier(.2,.8,.2,1)",
                      }} />
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginTop: 16, padding: "12px 14px", borderRadius: 12, border: "1px solid rgba(251,191,36,.18)", background: "rgba(245,158,11,.07)" }}>
                <span style={{ fontSize: 16 }}>⚠️</span>
                <p style={{ margin: 0, color: "#fef3c7", fontSize: 11, lineHeight: 1.55 }}>Publikum ti pouze napovídá. Nejvíce hlasů automaticky neznamená správnou odpověď!</p>
              </div>
            </div>
          </section>
        )}

        <div className="sq-answer-grid grid grid-cols-2 gap-3">
          {question.options.map((option, index) => (
            hiddenAnswerIndices.includes(index) && questionResults?.question_id !== question.id ? null : (
            <button
              key={index}
              type="button"
              disabled={
                selectedAnswer !== null ||
                remaining <= 0 ||
                loading
              }
              onClick={() => submitAnswer(index)}
              className={`${COLORS[index]} ${index % 2 === 0 ? "sq-answer-blue" : "sq-answer-red"} sq-answer-choice ${
                selectedAnswer === index ? "is-selected" : selectedAnswer !== null ? "is-unselected" : ""
              } ${
                showAnswerFeedback && questionResults?.question_id === question.id && questionResults.correct_index === index
                  ? "is-correct"
                  : showAnswerFeedback && selectedAnswer === index && resolvedCorrect === false
                    ? "is-wrong"
                    : ""
              } rounded-xl p-5 text-white font-black text-lg md:text-xl min-h-20 disabled:opacity-70 disabled:cursor-default transition`}
              aria-pressed={selectedAnswer === index}
            >
              <span className="sq-answer-choice-content">
                <span className="sq-answer-choice-text" style={{ fontSize: "clamp(1.3rem, 1.8vw, 1.65rem)", lineHeight: 1.4 }}>
                  <strong>{String.fromCharCode(65 + index)}:</strong> {option}
                </span>
                {showAnswerFeedback && questionResults?.question_id === question.id && (
                  <span className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold" aria-label="Hráči, kteří vybrali tuto odpověď">
                    {questionResults.players.filter((player) => player.answer_index === index).length > 0 ? (
                      questionResults.players
                        .filter((player) => player.answer_index === index)
                        .map((player) => (
                          <span key={player.id} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/25 px-2.5 py-1">
                            <span aria-hidden="true">{player.avatar || "🎮"}</span>
                            <span>{player.nickname}</span>
                          </span>
                        ))
                    ) : (
                      <span className="text-white/65">Nikdo tuto odpověď nevybral</span>
                    )}
                  </span>
                )}
                {selectedAnswer === index && !showAnswerFeedback && <span className="sq-answer-choice-mark" aria-label="Vybráno">✓</span>}
                {showAnswerFeedback && questionResults?.question_id === question.id && questionResults.correct_index === index && <span className="sq-answer-choice-mark" aria-label="Správná odpověď">✓</span>}
                {showAnswerFeedback && selectedAnswer === index && resolvedCorrect === false && <span className="sq-answer-choice-mark" aria-label="Špatná odpověď">×</span>}
              </span>
            </button>
            )
          ))}
        </div>

        {selectedAnswer !== null && !answerResult && (
          <section className="sq-feedback-card sq-feedback-pending" aria-live="polite">
            <div className="sq-feedback-topline">
              <span className="sq-feedback-symbol">⌛</span>
              <div className="sq-feedback-title">
                <span className="sq-feedback-eyebrow">SHADOWQUIZ · VYHODNOCENÍ</span>
                <h3>Odpověď byla odeslána</h3>
                <p>Čekáme na vyhodnocení otázky a ostatní hráče.</p>
              </div>
              <span className="sq-feedback-pulse" />
            </div>
          </section>
        )}

        {showAnswerFeedback && questionResults?.question_id === question.id && (
          <section
            aria-live="polite"
            className={`sq-feedback-card ${
              resolvedCorrect === true
                ? "sq-feedback-correct"
                : resolvedCorrect === false
                  ? "sq-feedback-wrong"
                  : "sq-feedback-timeout"
            }`}
          >
            <div className="sq-feedback-topline">
              <span className="sq-feedback-symbol">
                {resolvedCorrect === true ? "✓" : resolvedCorrect === false ? "×" : "⌛"}
              </span>
              <div className="sq-feedback-title">
                <span className="sq-feedback-eyebrow">
                  {resolvedCorrect === true ? "SPRÁVNÁ ODPOVĚĎ" : resolvedCorrect === false ? "NESPRÁVNÁ ODPOVĚĎ" : "ČAS VYPRŠEL"}
                </span>
                <h3>
                  {resolvedCorrect === true ? "Skvělá práce!" : resolvedCorrect === false ? "Tentokrát to nevyšlo." : "Odpověď už nelze odeslat."}
                </h3>
                <p>
                  {resolvedCorrect === true
                    ? "Získáváš body. Pokračujeme dál!"
                    : "Podívej se na správné řešení a připrav se na další otázku."}
                </p>
              </div>
              {answerResult && (
                <div className="sq-feedback-points">
                  <span>ZÍSKANÉ BODY</span>
                  <strong>{answerResult.points > 0 ? "+" : ""}{answerResult.points}</strong>
                  <small>BODŮ</small>
                </div>
              )}
            </div>

            <div className="sq-feedback-details">
              <div className="sq-feedback-detail sq-feedback-answer">
                <span className="sq-feedback-detail-label">SPRÁVNÁ ODPOVĚĎ</span>
                <strong>{questionResults.correct_answer}</strong>
              </div>
              <div className="sq-feedback-detail">
                <span className="sq-feedback-detail-label">TVOJE ODPOVĚĎ</span>
                <strong>{selectedAnswer !== null ? question.options[selectedAnswer] : "Bez odpovědi"}</strong>
                <span className={`sq-feedback-verdict ${resolvedCorrect ? "is-correct" : "is-wrong"}`}>
                  {resolvedCorrect === true ? "✓ SPRÁVNĚ" : "✕ NESPRÁVNĚ"}
                </span>
              </div>
              <div className="sq-feedback-detail sq-feedback-players">
                <span className="sq-feedback-detail-label">ODPOVĚDĚLO HRÁČŮ</span>
                <strong>{progress.answered}<small> / {progress.total}</small></strong>
                <div className="sq-feedback-mini-track">
                  <span style={{ width: `${progress.total > 0 ? Math.min(100, (progress.answered / progress.total) * 100) : 0}%` }} />
                </div>
              </div>
            </div>
            <div className="sq-feedback-footer">
              <span className="sq-feedback-footer-dot" />
              Další otázka se připravuje automaticky
            </div>
          </section>
        )}

        {remaining === 0 && !answerResult && !myQuestionResult?.answer_index && questionResults?.question_id !== question.id && (
          <div className="mt-6 rounded-xl border border-rose-400/25 bg-rose-950/30 px-4 py-3 text-sm font-bold text-rose-200">
            Čas vypršel. Čekáme na vyhodnocení odpovědí…
          </div>
        )}

        {isHost && (
          <section className={`sq-answer-status ${everyoneAnswered ? "is-complete" : remaining <= 0 ? "is-expired" : "is-waiting"}`} aria-live="polite">
            <div className="sq-answer-status-head">
              <div className="sq-answer-status-heading">
                <span className="sq-answer-status-kicker">PRŮBĚH HERNÍHO KOLA</span>
                <h3><span aria-hidden="true">👥</span> ODPOVĚDI HRÁČŮ</h3>
                <p>Aktuální přehled odpovědí v této otázce</p>
              </div>
              <div className="sq-answer-status-count" aria-label={`${progress.answered} z ${progress.total} odpovědí`}>
                <strong>{progress.answered}<i>/{progress.total}</i></strong>
                <span>ODPOVĚDÍ</span>
              </div>
            </div>

            <div className="sq-answer-status-track" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.answered}>
              <span style={{ width: `${progress.total > 0 ? Math.min(100, (progress.answered / progress.total) * 100) : 0}%` }} />
            </div>

            <div className="sq-answer-status-message">
              <span className="sq-answer-status-indicator" />
              <p>
                {everyoneAnswered
                  ? "Všichni hráči odpověděli. Další otázka se spustí automaticky."
                  : remaining <= 0
                    ? "Čas vypršel. Další otázka se spustí automaticky."
                    : "Čekáme na odpovědi ostatních hráčů."}
              </p>
            </div>
            {questionResults?.question_id === question.id && (
              <div className="sq-answer-status-next">
                <span className="sq-answer-status-next-icon">➜</span>
                <div>
                  <strong>DALŠÍ OTÁZKA</strong>
                  <span>Spustí se automaticky za chvíli…</span>
                </div>
                <span className="sq-answer-status-pulse" />
              </div>
            )}
          </section>
        )}


        {errorMessage && (
          <p className="mt-4 text-red-400">{errorMessage}</p>
        )}
        {questionTransitioning && (
          <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl border border-cyan-300/20 bg-slate-950/85 px-6 text-center backdrop-blur-md">
            <div className="animate-pulse">
              <div className="text-4xl">⚡</div>
              <p className="mt-3 text-xs font-black tracking-[0.3em] text-cyan-300">SHADOWQUIZ</p>
              <p className="mt-2 text-xl font-black text-white">PŘIPRAVUJEME DALŠÍ OTÁZKU</p>
              <p className="mt-2 text-sm text-slate-300">Ještě okamžik…</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderResults() {
    const sortedPlayers = [...players].sort(
      (a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, "cs")
    );

    // Soutěžní pořadí: shodný počet bodů znamená shodné místo.
    // Další pořadí přeskočí počet obsazených pozic (1., 1., 3.).
    const rankedPlayers = sortedPlayers.map((player, index) => {
      const rank = sortedPlayers.findIndex((candidate) => candidate.score === player.score) + 1;
      return { ...player, rank, originalIndex: index };
    });
    const podium = rankedPlayers.filter((player) => player.rank <= 3);
    const rest = rankedPlayers.filter((player) => player.rank > 3);

    const placeLabel = (rank: number) => {
      if (rank === 1) return "ŠAMPION";
      if (rank === 2) return "2. MÍSTO";
      if (rank === 3) return "3. MÍSTO";
      return `${rank}. MÍSTO`;
    };
    const medalFor = (rank: number) => rank === 1 ? "🥇" : rank === 2 ? "🥈" : "🥉";

    return (
      <section className="sq-results-panel sq-results-cinematic" aria-label="Konečné výsledky soutěže">
        <div className="sq-results-heading">
          <span className="sq-results-kicker">SHADOWQUIZ · VÝSLEDKY HRY</span>
          <div className="sq-results-trophy" aria-hidden="true">🏆</div>
          <h2>KONEC SOUTĚŽE!</h2>
          <p>Souboj je u konce. Tohle je konečné pořadí šampionů.</p>
          {rankedPlayers.length > 0 && (
            <div className="sq-results-winner-line">
              {rankedPlayers.filter((player) => player.rank === 1).length > 1
                ? "🏆 VÍTĚZOVÉ SOUTĚŽE"
                : "🏆 VÍTĚZ SOUTĚŽE"}
            </div>
          )}
        </div>

        {podium.length > 0 && (
          <div className={`sq-podium sq-podium-count-${Math.min(podium.length, 3)} ${podium.length > 3 ? "sq-podium-many" : ""}`}>
            {podium.map((player) => (
              <article
                className={`sq-podium-card sq-podium-rank-${player.rank} ${player.rank === 1 ? "sq-podium-first" : player.rank === 2 ? "sq-podium-second" : "sq-podium-third"}`}
                key={player.id}
              >
                <span className="sq-podium-medal">{medalFor(player.rank)}</span>
                <span className="sq-podium-place">{placeLabel(player.rank)}</span>
                <span className="sq-podium-avatar">{player.avatar || "🎮"}</span>
                <strong className="sq-podium-name" title={player.nickname}>{player.nickname}</strong>
                <span className="sq-podium-score">{player.score.toLocaleString("cs-CZ")} bodů</span>
                {player.rank === 1 && <span className="sq-podium-crown">VÍTĚZ</span>}
              </article>
            ))}
          </div>
        )}

        {rest.length > 0 && (
          <div className="sq-results-table-wrap">
            <div className="sq-results-table-heading">
              <span>POŘADÍ</span>
              <span>HRÁČ</span>
              <span>BODY</span>
            </div>
            <ol className="sq-results-list">
              {rest.map((player) => (
                <li className="sq-results-row" key={player.id}>
                  <span className="sq-results-rank">{player.rank}.</span>
                  <span className="sq-results-player">
                    <span className="sq-results-avatar">{player.avatar || "🎮"}</span>
                    <strong>{player.nickname}</strong>
                  </span>
                  <strong className="sq-results-points">{player.score.toLocaleString("cs-CZ")}</strong>
                </li>
              ))}
            </ol>
          </div>
        )}

        {sortedPlayers.length === 0 && (
          <p className="sq-results-empty">Výsledky zatím nejsou k dispozici.</p>
        )}
        <div className="sq-results-footer-note">DĚKUJEME ZA HRU · SHADOWQUIZ BY SHADOWCORE</div>
      </section>
    );
  }

  const isHome = screen === "home";

  if (isHome) {
    return (
      <main className="sq-poster-page">
        <div className="sq-poster-stage">
          <header className="sq-home-brand">
            <div className="sq-home-eyebrow">
              VĚDOMOSTNÍ SOUBOJE PRO KAŽDÉHO
            </div>

            <h1 className="sq-home-logo">
              SHADOW<span>QUIZ</span>
            </h1>

            <div className="sq-home-byline">
              BY SHADOWCORE · HERNÍ KOMUNITA
            </div>

            <p className="sq-home-tagline">
              Otestuj své znalosti.{" "}
              <span className="sq-red">Překonej ostatní.</span>{" "}
              <span className="sq-blue">Staň se šampionem.</span>
            </p>

            <p className="sq-home-description">
              Vědomostní souboje pro každého. Vyber si kategorii,
              pozvi přátele a ukaž, co v tobě je.
            </p>
          </header>

          <div className="sq-home-actions">
            <button
              type="button"
              className="sq-home-button"
              onClick={() => router.push("/create")}
            >
              <span className="sq-home-button-art-wrap" aria-hidden="true"><img className="sq-home-button-art" src="/shadowquiz-create-art.png" alt="" /></span>
              <span className="sq-home-button-label">
                VYTVOŘIT MÍSTNOST
                <small>Založ vlastní soutěž</small>
              </span>
            </button>

            <button
              type="button"
              className="sq-home-button sq-home-button-blue"
              onClick={() => router.push("/join")}
            >
              <span className="sq-home-button-art-wrap" aria-hidden="true"><img className="sq-home-button-art" src="/shadowquiz-join-art.png" alt="" /></span>
              <span className="sq-home-button-label">
                PŘIPOJIT SE DO HRY
                <small>Zadej PIN a hraj s ostatními</small>
              </span>
            </button>
          </div>

          <nav className="sq-home-features" aria-label="Vlastnosti ShadowQuiz">
            <div className="sq-home-feature"><span aria-hidden="true">🏆</span><strong>Soutěž</strong></div>
            <div className="sq-home-feature"><span aria-hidden="true">🧠</span><strong>Vědomosti</strong></div>
            <div className="sq-home-feature"><span aria-hidden="true">👥</span><strong>Přátelé</strong></div>
            <div className="sq-home-feature"><span aria-hidden="true">📊</span><strong>Žebříček</strong></div>
            <div className="sq-home-feature"><span aria-hidden="true">∞</span><strong>Zábava pro každého</strong></div>
          </nav>

          <a
            className="sq-home-discord"
            href="https://discord.gg/9X6V5vC3AT"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Připojit se ke komunitě ShadowCore na Discordu"
          >
            <span className="sq-home-discord-icon" aria-hidden="true">🎮</span>
            <span className="sq-home-discord-copy">
              Přidej se k naší komunitě ShadowCore na Discordu
              <strong>discord.gg/9X6V5vC3AT ↗</strong>
            </span>
          </a>
        </div>
      </main>
    );
  }

  const pageTitle =
    screen === "create" ? "VYTVOŘIT MÍSTNOST" :
    screen === "join" ? "PŘIPOJIT SE DO HRY" :
    "HERNÍ MÍSTNOST";

  return (
    <main className={`sq-shell sq-game-screen min-h-screen min-h-[100svh] text-white flex items-center justify-center px-4 py-8 md:px-8 ${screen === "room" ? "sq-room-screen" : ""}`}>
      <div className="sq-atmosphere" aria-hidden="true">
        <div className="sq-hood" />
        <div className="sq-orbit sq-orbit-red" />
        <div className="sq-orbit sq-orbit-blue" />
        <div className="sq-beam sq-beam-left" />
        <div className="sq-beam sq-beam-right" />
        <div className="sq-floor" />
      </div>

      <div className="relative z-10 w-full max-w-5xl text-center">
        <header className="sq-brand mb-7 md:mb-9">
          <div className="sq-brand-kicker">VĚDOMOSTNÍ SOUBOJE PRO KAŽDÉHO</div>
          <button type="button" className="sq-logo-button" onClick={() => router.push("/")} aria-label="Zpět na úvodní stránku">
            <span className="sq-logo">SHADOW<span>QUIZ</span></span>
          </button>
          <div className="sq-byline"><span /> BY SHADOWCORE <span /> HERNÍ KOMUNITA</div>
          <h1 className="sq-route-title">{pageTitle}</h1>
          {screen === "create" && <p className="sq-hero-copy">Vytvoř novou soutěž, vyber kategorii a pozvi přátele.</p>}
          {screen === "room" && <p className="sq-hero-copy">Tvoje herní místnost ShadowQuiz.</p>}
        </header>

        {screen === "create" && (
          <section className="sq-route-panel">
            <div className="mb-5 text-left">
              <label htmlFor="hostNickname" className="mb-2 block text-sm font-bold text-gray-300">
                👤 TVOJE JMÉNO VE HŘE
              </label>
              <input
                id="hostNickname"
                type="text"
                value={hostNickname}
                onChange={(e) => setHostNickname(e.target.value.slice(0, 20))}
                placeholder="Zadej svou přezdívku"
                maxLength={20}
                autoComplete="nickname"
                className="sq-field"
              />
            </div>

            <div className="sq-create-room-types mb-4 w-full">
              <button type="button" onClick={() => setRoomType("public")}
                className={`sq-category-card sq-create-choice ${roomType === "public" ? "ring-2 ring-green-400" : ""}`}
                data-tip="Veřejná místnost se zobrazí v seznamu a připojit se může kdokoliv.">
                <span className="text-3xl">🌐</span>
                <span className="font-black text-base">VEŘEJNÁ</span>
              </button>
              <button type="button" onClick={() => setRoomType("private")}
                className={`sq-category-card sq-create-choice ${roomType === "private" ? "ring-2 ring-cyan-400" : ""}`}
                data-tip="Soukromá místnost je přístupná pouze hráčům se šestímístným PINem.">
                <span className="text-3xl">🔒</span>
                <span className="font-black text-base">SOUKROMÁ</span>
              </button>
            </div>

            {roomType === "public" && (
              <div className="mb-5 text-left">
                <label htmlFor="roomName" className="mb-2 block text-sm font-bold text-gray-300">NÁZEV VEŘEJNÉ MÍSTNOSTI</label>
                <input id="roomName" type="text" value={roomName}
                  onChange={(e) => setRoomName(e.target.value.slice(0, 30))}
                  placeholder="Např. Večerní kvíz" maxLength={30} className="sq-field" />
                <p className="mt-2 text-xs text-gray-400">Místnost uvidí všichni hráči v seznamu veřejných her.</p>
              </div>
            )}

            <div className="mb-5 text-left">
              <h3 className="mb-3 text-sm font-black tracking-wide text-white">🎮 DÉLKA HRY</h3>
              <div className="sq-create-game-modes">
                <button type="button" onClick={() => setGameMode("quick")}
                  className={`sq-category-card sq-create-choice sq-mode-choice ${gameMode === "quick" ? "ring-2 ring-cyan-300 bg-cyan-400/10" : ""}`}
                  data-tip="Krátký a svižný kvíz na 5 otázek. Ideální, když si chcete rychle zahrát.">
                  <span className="text-2xl">⚡</span>
                  <span className="font-black">RYCHLOVKA</span>
                  <span className="sq-mode-count">5 OTÁZEK</span>
                </button>
                <button type="button" onClick={() => setGameMode("classic")}
                  className={`sq-category-card sq-create-choice sq-mode-choice ${gameMode === "classic" ? "ring-2 ring-emerald-300 bg-emerald-400/10" : ""}`}
                  data-tip="Vyvážená hra na 12 otázek. Tak akorát dlouhý souboj pro všechny.">
                  <span className="text-2xl">🎯</span>
                  <span className="font-black">KLASIKA</span>
                  <span className="sq-mode-count">12 OTÁZEK</span>
                </button>
                <button type="button" onClick={() => setGameMode("marathon")}
                  className={`sq-category-card sq-create-choice sq-mode-choice ${gameMode === "marathon" ? "ring-2 ring-orange-300 bg-orange-400/10" : ""}`}
                  data-tip="Dlouhý kvíz na 20 otázek pro ty, kteří chtějí pořádnou výzvu.">
                  <span className="text-2xl">🔥</span>
                  <span className="font-black">MARATON</span>
                  <span className="sq-mode-count">20 OTÁZEK</span>
                </button>
              </div>
            </div>

            <p className="mb-5 text-left text-sm text-gray-400">Téma soutěže vyberete společně hlasováním v herní místnosti.</p>
            {errorMessage && <p className="mt-4 text-red-300 text-sm">{errorMessage}</p>}
            <button type="button" onClick={createRoom} disabled={loading || (roomType === "public" && roomName.trim().length < 3)} className="sq-route-submit sq-route-submit-red">
              {loading ? "VYTVOŘÍM MÍSTNOST..." : roomType === "public" ? "VYTVOŘIT VEŘEJNOU MÍSTNOST" : "VYTVOŘIT SOUKROMOU MÍSTNOST"}
            </button>
            <button type="button" onClick={backToHome} className="sq-route-back">← ZPĚT NA ÚVOD</button>
          </section>
        )}

        {screen === "join" && (
          <section className="sq-route-panel sq-join-panel" style={{ width: "100%", maxWidth: "1100px", marginLeft: "auto", marginRight: "auto" }}>
            <label className="sq-field-label" htmlFor="nickname">TVOJE PŘEZDÍVKA</label>
            <input id="nickname" value={nickname}
              onChange={(e) => setNickname(e.target.value.slice(0, 20))}
              placeholder="Jak ti máme říkat?" maxLength={20}
              autoComplete="nickname" className="sq-field" />

            <div className="sq-join-columns mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-start">
              <div className="sq-lobby-card sq-public-lobby-card rounded-2xl border border-cyan-400/25 bg-slate-950/55 p-4 text-left shadow-lg">
                <div className="sq-lobby-heading mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-black text-white">🌐 VEŘEJNÉ MÍSTNOSTI</h2>
                    <p className="mt-1 text-[11px] text-slate-400">Vyber si hru a připoj se.</p>
                  </div>
                  <button type="button" onClick={() => void loadPublicRooms()} disabled={publicRoomsLoading}
                    aria-label="Obnovit seznam veřejných místností"
                    className={`sq-refresh-button ${publicRoomsLoading ? "is-loading" : ""}`}>
                    <span className="sq-refresh-icon" aria-hidden="true">↻</span>
                    <span>{publicRoomsLoading ? "NAČÍTÁM" : "OBNOVIT"}</span>
                  </button>
                </div>

                {publicRooms.length === 0 ? (
                  <div className="flex min-h-32 items-center justify-center rounded-xl border border-white/10 bg-white/5 p-5 text-center text-sm text-gray-400">
                    {publicRoomsLoading ? "Načítám veřejné místnosti…" : "Momentálně nejsou otevřené žádné veřejné místnosti."}
                  </div>
                ) : (
                  <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                    {publicRooms.map((room) => (
                      <div key={room.room_id} className="rounded-xl border border-cyan-400/20 bg-white/5 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-black text-white">{room.room_name}</h3>
                          <span className="shrink-0 text-[10px] font-bold text-green-300">VEŘEJNÁ</span>
                        </div>
                        <p className="mt-1 text-xs text-gray-400">Hostitel: {room.host_name}</p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-xs text-gray-300">♟ {room.player_count} hráčů</span>
                          <button type="button" onClick={() => void joinPublicRoom(room)}
                            disabled={loading || nickname.trim().length < 2}
                            className="rounded-lg bg-gradient-to-r from-cyan-700 to-blue-700 px-3 py-2 text-xs font-black text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">
                            {loading ? "PŘIPOJUJI…" : "PŘIPOJIT SE"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sq-lobby-card sq-private-lobby-card rounded-2xl border border-amber-400/20 bg-slate-950/55 p-4 text-left shadow-lg">
                <h2 className="mb-4 text-base font-black text-white">🔒 SOUKROMÁ MÍSTNOST</h2>
                <label className="sq-field-label" htmlFor="playerPin">ŠESTIMÍSTNÝ PIN MÍSTNOSTI</label>
                <input id="playerPin" value={playerPin}
                  onChange={(e) => setPlayerPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000" maxLength={6} inputMode="numeric"
                  autoComplete="one-time-code" className="sq-field sq-pin-field" />
                <button type="button" onClick={joinRoom} disabled={loading || nickname.trim().length < 2 || playerPin.length !== 6}
                  className="sq-route-submit sq-route-submit-blue">
                  {loading ? "PŘIPOJUJI…" : "PŘIPOJIT SE PŘES PIN"}
                </button>
                <p className="mt-3 text-xs text-gray-500">Soukromou místnost otevřeš pomocí PINu od hostitele.</p>
              </div>
            </div>

            {errorMessage && <p className="mt-4 text-red-300 text-sm">{errorMessage}</p>}
            <button type="button" onClick={backToHome} className="sq-route-back">← ZPĚT NA ÚVOD</button>
          </section>
        )}

        {screen === "room" && (
          <section className="sq-route-panel sq-room-panel">
            {!sessionReady ? (
              <div className="py-12 text-gray-300">Obnovuji herní místnost…</div>
            ) : !roomPin && !joined ? (
              <div className="py-8">
                <h2 className="text-xl font-black text-red-300">HERNÍ RELACE NENALEZENA</h2>
                <p className="mt-3 text-gray-300">{errorMessage || "Vrať se na připojení a zadej PIN znovu."}</p>
                <button type="button" onClick={() => router.push("/join")} className="sq-route-submit sq-route-submit-blue">PŘIPOJIT SE DO HRY</button>
                <button type="button" onClick={backToHome} className="sq-route-back">ZPĚT NA ÚVOD</button>
              </div>
            ) : roomPin ? (
              <>
                {activeRoomType === "private" && gameStatus !== "playing" && !voteStatus?.vote_started && !voteStatus?.vote_finished && (
                  <>
                    <div className="sq-room-pin-label">PIN MÍSTNOSTI:</div>
                    <div className="sq-room-pin">{roomPin}</div>
                  </>
                )}
                {gameStatus === "waiting" && (
                  <>
                    
                    <div className="sq-players-panel mt-7">
                      <div className="sq-players-header">
                        <div className="sq-players-heading">
                          <span className="sq-players-heading-icon" aria-hidden="true">♟</span>
                          <div>
                            <p className="sq-players-kicker">LOBBY · SEZNAM ÚČASTNÍKŮ</p>
                            <h2 className="sq-players-title">PŘIPOJENÍ HRÁČI</h2>
                          </div>
                        </div>
                        <span className="sq-players-count"><strong>{players.length}</strong><i>/</i><small>HRÁČI</small></span>
                      </div>
                      {players.length === 0 ? (
                        <div className="sq-players-empty">
                          <span aria-hidden="true">⌛</span>
                          <p>Čekáme na první hráče…</p>
                          <small>Jakmile se někdo připojí, zobrazí se zde.</small>
                        </div>
                      ) : (
                        <div className="sq-players-list">
                          {players.map((player, index) => (
                            <div key={player.id} className="sq-player-row">
                              <span className="sq-player-index">{String(index + 1).padStart(2, "0")}</span>
                              <span className="sq-player-avatar">{player.avatar || "🎮"}</span>
                              <span className="sq-player-name">{player.nickname}</span>
                              <span className="sq-player-status"><i />PŘIPOJEN</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {renderCategoryVoting()}
                  </>
                )}
                {gameStatus === "playing" && renderQuestion()}
                {gameStatus === "finished" && renderResults()}
                {errorMessage && <p className="mt-4 text-red-300">{errorMessage}</p>}
              </>
            ) : (
              <>
                {activeRoomType === "private" && gameStatus !== "playing" && !voteStatus?.vote_started && !voteStatus?.vote_finished && (
                  <>
                    <div className="sq-room-pin-label">PIN MÍSTNOSTI:</div>
                    <div className="sq-room-pin">{playerPin}</div>
                  </>
                )}
                {gameStatus === "waiting" && (
                  <>
                    <div className="text-5xl mb-5">🎉</div>
                    <h2 className="text-3xl font-black text-green-300">JSI VE HŘE!</h2>
                    <p className="text-gray-200 mt-4">Vítej, {nickname}!</p>
                    <p className="text-gray-400 mt-3">Čekáme, až hostitel zahájí soutěž.</p>
                    <div className="sq-players-panel mt-7">
                      <div className="sq-players-header">
                        <div className="sq-players-heading">
                          <span className="sq-players-heading-icon" aria-hidden="true">♟</span>
                          <div>
                            <p className="sq-players-kicker">LOBBY · SEZNAM ÚČASTNÍKŮ</p>
                            <h2 className="sq-players-title">HRÁČI V MÍSTNOSTI</h2>
                          </div>
                        </div>
                        <span className="sq-players-count"><strong>{players.length}</strong><i>/</i><small>HRÁČI</small></span>
                      </div>
                      <div className="sq-players-list">
                        {players.map((player, index) => (
                          <div key={player.id} className="sq-player-row">
                            <span className="sq-player-index">{String(index + 1).padStart(2, "0")}</span>
                            <span className="sq-player-avatar">{player.avatar || "🎮"}</span>
                            <span className="sq-player-name">{player.nickname}</span>
                            <span className="sq-player-status"><i />PŘIPOJEN</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    {renderCategoryVoting()}
                  </>
                )}
                {gameStatus === "playing" && <><div className="sq-player-role">HRÁČ · {nickname}</div>{renderQuestion()}</>}
                {gameStatus === "finished" && renderResults()}
              </>
            )}
            <button type="button" onClick={backToHome} className="sq-route-back">ZPĚT NA ÚVOD</button>
          </section>
        )}

        <p className="sq-footer">SHADOWQUIZ © 2026 <span>·</span> VYTVOŘENO PRO HRÁČE <span>·</span> BY SHADOWCORE</p>
      </div>
    </main>
  );
}
