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
  const [wakeDecisionOrder, setWakeDecisionOrder] = useState<string[]>([]);
  const wakeRequestsWithOverrides = demoState.wakeRequests.map((wake) => ({
    ...wake,
    status: wakeStatusOverrides[wake.id] ?? wake.status
  }));
  const decidedWakeIds = new Set(wakeDecisionOrder);
  const effectiveState = {
    ...demoState,
    wakeRequests: [
      ...wakeRequestsWithOverrides.filter((wake) => !decidedWakeIds.has(wake.id)),
      ...wakeDecisionOrder.flatMap((wakeId) => wakeRequestsWithOverrides.filter((wake) => wake.id === wakeId))
    ]
  };

  const handleWakeStatusChange = (wakeId: string, status: Extract<WakeStatus, "approved" | "rejected">) => {
    setWakeStatusOverrides((currentOverrides) => ({ ...currentOverrides, [wakeId]: status }));
    setWakeDecisionOrder((currentOrder) => [...currentOrder.filter((currentWakeId) => currentWakeId !== wakeId), wakeId]);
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
