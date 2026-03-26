import React, { useState } from 'react'
import GraphPanel from './components/GraphPanel'
import ChatPanel from './components/ChatPanel'

function App() {
  const [highlightedIds, setHighlightedIds] = useState([]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white">
      {/* Left Panel: Contextual Graph (70%) */}
      <div className="relative w-[70%] h-full">
        <GraphPanel highlightedIds={highlightedIds} />
      </div>

      {/* Right Panel: Data Chat Interface (30%) */}
      <div className="relative w-[30%] h-full border-l border-slate-200 shadow-sm z-10 flex flex-col">
        <ChatPanel onHighlightIds={setHighlightedIds} />
      </div>
    </div>
  )
}

export default App

