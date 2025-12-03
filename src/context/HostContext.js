import { createContext, useContext } from "react";

export const HostContext = createContext({
    logs: [],
    connectionStatus: "disconnected",
    sendCommand: () => false,
});

export function useHostContext() {
    return useContext(HostContext);
}
