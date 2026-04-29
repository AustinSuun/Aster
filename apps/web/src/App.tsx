import { useState } from "react";
import { demoState, type WakeStatus } from "./api";
import { Layout, type ViewId } from "./components/Layout";
import { ConversationView } from "./views/ConversationView";
import { OverviewView } from "./views/OverviewView";
import { RunView } from "./views/RunView";

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("run");
  const [wakeStatusOverrides, setWakeStatusOverrides] = useState<
    Record<string, Extract<WakeStatus, "approved" | "rejected">>
  >({});
  const effectiveState = {
    ...demoState,
    wakeRequests: demoState.wakeRequests.map((wake) => ({
      ...wake,
      status: wakeStatusOverrides[wake.id] ?? wake.status
    }))
  };

  const handleWakeStatusChange = (wakeId: string, status: Extract<WakeStatus, "approved" | "rejected">) => {
    setWakeStatusOverrides((currentOverrides) => ({ ...currentOverrides, [wakeId]: status }));
  };

  return (
    <Layout activeView={activeView} onViewChange={setActiveView}>
      {activeView === "overview" ? <OverviewView state={effectiveState} /> : null}
      {activeView === "run" ? <RunView state={effectiveState} /> : null}
      {activeView === "conversation" ? (
        <ConversationView state={effectiveState} onWakeStatusChange={handleWakeStatusChange} />
      ) : null}
    </Layout>
  );
}
