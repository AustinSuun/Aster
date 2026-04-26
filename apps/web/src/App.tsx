import { useState } from "react";
import { demoState } from "./api";
import { Layout, type ViewId } from "./components/Layout";
import { ConversationView } from "./views/ConversationView";
import { OverviewView } from "./views/OverviewView";
import { RunView } from "./views/RunView";

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("run");

  return (
    <Layout activeView={activeView} onViewChange={setActiveView}>
      {activeView === "overview" ? <OverviewView state={demoState} /> : null}
      {activeView === "run" ? <RunView state={demoState} /> : null}
      {activeView === "conversation" ? <ConversationView state={demoState} /> : null}
    </Layout>
  );
}
