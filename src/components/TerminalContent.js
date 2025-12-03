import { useEffect, useRef, useState } from "react";
import { useHostContext } from "../context/HostContext";

export default function TerminalContent() {
    const { logs, sendCommand, connectionStatus } = useHostContext();
    const [input, setInput] = useState("");
    const scrollRef = useRef(null);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [logs]);

    const onSubmit = (event) => {
        event.preventDefault();
        const trimmed = input.trim();
        if (!trimmed) return;
        if (sendCommand(trimmed)) {
            setInput("");
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <div
                ref={scrollRef}
                className="h-64 overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-300"
            >
                {logs.length === 0 ? (
                    <span className="text-zinc-500">Waiting for host messages…</span>
                ) : (
                    logs.map((log) => (
                        <div key={log.id} className="flex items-start gap-2">
                            <span className={log.direction === "out" ? "text-emerald-400" : "text-sky-400"}>
                                {log.direction === "out" ? ">>" : "<<"}
                            </span>
                            <pre className="whitespace-pre-wrap break-words text-left">{log.text}</pre>
                        </div>
                    ))
                )}
            </div>

            <form onSubmit={onSubmit} className="flex gap-2">
                <input
                    type="text"
                    className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    placeholder="Type a command to send to the host..."
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                />
                <button
                    type="submit"
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                    disabled={!input.trim()}
                >
                    Send
                </button>
            </form>

            <div className="text-xs text-zinc-500">
                Connection: <span className="font-semibold text-zinc-300">{connectionStatus}</span>
            </div>
        </div>
    );
}
