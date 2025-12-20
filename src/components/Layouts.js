import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Play, PlayCircle, Square, Octagon } from "lucide-react";
import SideBar from "./SideBar";
import Progress from "./Progress";
import { HostContext } from "../context/HostContext";

const STATES = { idle: "IDLE", running: "RUNNING", paused: "PAUSED", eStopped: "E_STOP", finished: "FINISHED", reset:"RESET" };
const WS_BASE = (process.env.REACT_APP_HOST_WS || "ws://pi.local:8888/socket").trim();
const WS_URL = WS_BASE.endsWith("/socket") ? WS_BASE : `${WS_BASE.replace(/\/+$/, "")}/socket`;

const clampProgress = (value) => Math.max(0, Math.min(100, value));

export default function Layout({ children }) {
    const [progress, setProgress] = useState(0);
    const [state, setState] = useState(STATES.idle);
    const [jobId, setJobId] = useState(null);
    const [connectionStatus, setConnectionStatus] = useState("disconnected");
    const [logs, setLogs] = useState([]);
    const socketRef = useRef(null);
    const retryTimerRef = useRef(null);

    const canStart  = state === STATES.idle || state === STATES.finished || state === STATES.reset;
    const canResume = state === STATES.paused || state === STATES.eStopped;
    const canStop   = state === STATES.running || state === STATES.paused;
    const canEStop  = state !== STATES.eStopped;
    const canReset  = state === STATES.eStopped;

    const stateLabel = useMemo(() => {
        switch (state) {
            case STATES.running: return "Running";
            case STATES.paused: return "Paused";
            case STATES.eStopped: return "Emergency Stopped";
            case STATES.finished: return "Complete";
            default: return "Idle";
        }
    }, [state]);

    const pushLog = useCallback((entry) => {
        setLogs((prev) => {
            const next = [...prev, { ...entry, id: `${Date.now()}-${Math.random()}` }];
            return next.slice(-200);
        });
    }, []);

    useEffect(() => {
        let closed = false;

        const cleanupSocket = () => {
            if (socketRef.current) {
                socketRef.current.onopen = null;
                socketRef.current.onmessage = null;
                socketRef.current.onclose = null;
                socketRef.current.onerror = null;
                socketRef.current.close();
                socketRef.current = null;
            }
        };

        const scheduleReconnect = () => {
            if (retryTimerRef.current || closed) return;
            setConnectionStatus("reconnecting");
            retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null;
                connect();
            }, 2000);
        };

        const connect = () => {
            if (closed) return;
            cleanupSocket();
            setConnectionStatus("connecting");
            try {
                const socket = new WebSocket(WS_URL);
                socketRef.current = socket;

                socket.onopen = () => {
                    setConnectionStatus("connected");
                    pushLog({ direction: "in", text: "Connected to host websocket." });
                };

                socket.onmessage = (event) => {
                    let payload;
                    try {
                        payload = JSON.parse(event.data);
                    } catch {
                        payload = { type: "raw", message: event.data };
                    }
                    pushLog({ direction: "in", text: JSON.stringify(payload, null, 2) });

                    if (typeof payload.progress === "number") {
                        setProgress(clampProgress(payload.progress));
                    }
                    if (payload.state) {
                        setState(payload.state);
                    }
                    if (payload.jobId !== undefined) {
                        setJobId(payload.jobId);
                    }
                };

                socket.onerror = (err) => {
                    console.error("Host websocket error", err);
                    pushLog({ direction: "in", text: "Websocket error. See console for details." });
                    scheduleReconnect();
                };

                socket.onclose = () => {
                    setConnectionStatus("disconnected");
                    pushLog({ direction: "in", text: "Disconnected from host websocket." });
                    scheduleReconnect();
                };
            } catch (err) {
                console.error("Failed to open websocket", err);
                pushLog({ direction: "in", text: "Failed to open websocket. Retrying..." });
                scheduleReconnect();
            }
        };

        connect();

        return () => {
            closed = true;
            if (retryTimerRef.current) {
                clearTimeout(retryTimerRef.current);
                retryTimerRef.current = null;
            }
            cleanupSocket();
        };
    }, [pushLog]);

    const sendCommand = useCallback((command) => {
        const socket = socketRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) {
            pushLog({ direction: "out", text: `Failed to send "${command}" (socket not ready)` });
            return false;
        }
        try {
            socket.send(command);
            pushLog({ direction: "out", text: command });
            return true;
        } catch (err) {
            console.error("Failed to send command", err);
            pushLog({ direction: "out", text: `Command "${command}" failed. See console.` });
            return false;
        }
    }, [pushLog]);

    const onStart = () => {
        if (sendCommand("start")) {
            setState(STATES.running);
            setProgress(0);
        }
    };

    const onResume = () => {
        if (sendCommand("resume")) {
            setState(STATES.running);
        }
    };

    const onStop = () => {
        if (sendCommand("stop")) {
            setState(STATES.paused);
        }
    };

    const onEStop = () => {
        if (sendCommand("estop")) {
            setState(STATES.eStopped);
        }
    };

    const onReset = () => {
        if (sendCommand("reset")) {
            setState(STATES.idle);
            setProgress(0);
            setJobId(null);
        }
    };

    useEffect(() => {
        if (state === STATES.finished) setProgress(100);
    }, [state]);

    return (
        <HostContext.Provider value={{ logs, sendCommand, connectionStatus }}>
            <div className="min-h-screen bg-zinc-900 text-zinc-100">
                <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-zinc-800 bg-zinc-900/80 px-4 py-3 backdrop-blur">
                    <div className="flex items-center gap-2 text-lg font-semibold">
                        <Box className="size-5" />
                        Tobor v.1
                    </div>

                    <div className="ml-6 flex-1">
                        <Progress value={progress} label={progress >= 100 ? "Complete" : `${Math.round(progress)}%`} />
                    </div>

                    <div className="ml-4 flex items-center gap-2">
                        <span className="mr-2 hidden text-xs text-zinc-400 sm:inline">
                            {stateLabel}{jobId ? ` · ${jobId}` : ""}
                        </span>

                        <button
                            onClick={onStart}
                            disabled={!canStart}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold
              ${canStart ? "bg-green-600 hover:bg-green-500 text-white" : "bg-green-900/40 text-green-200 cursor-not-allowed"}`}
                            aria-label="Start"
                            title="Start"
                        >
                            <Play className="size-4" /> Start
                        </button>

                        <button
                            onClick={onResume}
                            disabled={!canResume}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold
              ${canResume ? "bg-zinc-600 hover:bg-zinc-500 text-white" : "bg-zinc-800/60 text-zinc-300 cursor-not-allowed"}`}
                            aria-label="Resume"
                            title="Resume"
                        >
                            <PlayCircle className="size-4" /> Resume
                        </button>

                        <button
                            onClick={onStop}
                            disabled={!canStop}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold
              ${canStop ? "bg-amber-400 hover:bg-amber-300 text-black" : "bg-amber-900/30 text-amber-200 cursor-not-allowed"}`}
                            aria-label="Stop"
                            title="Stop (safe pause)"
                        >
                            <Square className="size-4" /> Stop
                        </button>

                        <button
                            onClick={onEStop}
                            disabled={!canEStop}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-extrabold
              ${canEStop ? "bg-red-600 hover:bg-red-500 text-white" : "bg-red-900/40 text-red-200 cursor-not-allowed"}`}
                            aria-label="Emergency Stop"
                            title="Emergency Stop (immediate halt)"
                        >
                            <Octagon className="size-4" /> E-Stop
                        </button>

                        <button
                            onClick={onReset}
                            disabled={!canReset}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold
              ${canReset ? "bg-sky-600 hover:bg-sky-500 text-white" : "bg-sky-900/40 text-sky-200 cursor-not-allowed"}`}
                            aria-label="Reset"
                            title="Reset from E-Stop to Idle"
                        >
                            Reset
                        </button>
                    </div>
                </header>

                <main className="mx-auto flex w-full max-w-6xl gap-4 px-4 py-4">
                    <aside className="sticky top-[64px] h-[calc(100vh-64px)] w-14 shrink-0 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-2">
                        <SideBar />
                    </aside>

                    <section className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
                        {children}
                    </section>
                </main>

                <footer className="border-t border-zinc-800 bg-zinc-900/80 px-4 py-2 text-sm text-zinc-500">
                    Host socket: {connectionStatus}{jobId ? ` · job ${jobId}` : ""} · {stateLabel}
                </footer>
            </div>
        </HostContext.Provider>
    );
}
