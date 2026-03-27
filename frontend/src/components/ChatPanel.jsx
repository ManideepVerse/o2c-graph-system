import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, Send, ChevronDown, ChevronUp, AlertTriangle, Loader2 } from 'lucide-react';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

const STARTER_QUERIES = [
  "Which products have the most billing documents?",
  "Trace billing document 90504248",
  "Show me broken O2C flows",
];

const SqlCollapsible = ({ sql }) => {
  const [expanded, setExpanded] = useState(false);
  if (!sql) return null;
  return (
    <div className="mt-2 text-xs border border-slate-200 rounded-md overflow-hidden bg-slate-100/50">
      <button 
        onClick={() => setExpanded(!expanded)} 
        className="w-full flex justify-between items-center bg-white px-3 py-1.5 text-slate-500 hover:bg-slate-50 border-b border-slate-100"
      >
        <span className="font-mono font-semibold">SQL Query</span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {expanded && (
        <div className="p-3 font-mono text-[11px] text-slate-700 whitespace-pre-wrap break-all overflow-x-auto">
          {sql}
        </div>
      )}
    </div>
  );
};

export default function ChatPanel({ onHighlightIds }) {
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'Hello! I can answer questions about the SAP dataset and translate them securely into SQL. What would you like to explore?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const sendMessage = async (textToSend) => {
    if (!textToSend.trim()) return;
    
    const userMsg = { role: 'user', text: textToSend };
    
    // Build history for backend, excluding current message, capped at 5 latest
    const recentMessages = messages.slice(-5);
    const historyPayload = recentMessages.map(m => ({
      role: m.role,
      content: m.text
    }));

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await axios.post(`${API_URL}/api/chat`, {
        message: textToSend,
        history: historyPayload
      });

      const data = res.data;
      // Guardrail detection: If the backend sends an answer but NO sql query, it's typically a guardrail OR error.
      const isGuardrail = !data.sql && (!data.rows || data.rows.length === 0);

      // Node ID highlighting logic
      // Find numbers that are purely IDs to pulse in the frontend graph
      const possibleIds = (data.answer.match(/\b\d{6,}\b/g) || []);
      if (onHighlightIds && possibleIds.length > 0) {
          onHighlightIds(possibleIds);
      } else if (onHighlightIds) {
          onHighlightIds([]);
      }

      setMessages(prev => [...prev, {
        role: 'assistant',
        text: data.answer,
        sql: data.sql,
        isGuardrail
      }]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: "Error connecting to the backend server. Please try again.",
        isGuardrail: true
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendClick = () => {
    sendMessage(input);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      sendMessage(input);
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-white">
      {/* Header */}
      <div className="h-16 flex items-center px-6 border-b border-slate-100 bg-slate-50/50 shrink-0">
        <MessageSquare size={18} className="text-blue-500 mr-2" />
        <h2 className="text-slate-700 font-medium tracking-tight">Data Assistant</h2>
      </div>

      {/* Body Area */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col space-y-4 bg-slate-50/30">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex w-full ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm relative shadow-sm ${
              msg.role === 'user' 
                ? 'bg-blue-500 text-white rounded-br-sm' 
                : msg.isGuardrail 
                  ? 'bg-amber-50 border border-amber-200 text-amber-900 rounded-tl-sm'
                  : 'bg-white border border-slate-100 text-slate-700 rounded-tl-sm'
            }`}>
              {msg.isGuardrail && (
                <div className="flex items-center mb-2 text-amber-600 font-semibold tracking-wide text-xs">
                  <AlertTriangle size={14} className="mr-1.5" />
                  GUARDRAIL ALERT
                </div>
              )}
              <div className="whitespace-pre-wrap leading-relaxed block">
                {msg.text}
              </div>
              {msg.role === 'assistant' && msg.sql && <SqlCollapsible sql={msg.sql} />}
            </div>
          </div>
        ))}
        
        {isLoading && (
          <div className="flex w-full justify-start">
            <div className="max-w-[85%] bg-white border border-slate-100 rounded-2xl rounded-tl-sm px-5 py-4 shadow-sm flex items-center space-x-2">
              <Loader2 size={16} className="animate-spin text-blue-500" />
              <span className="text-xs text-slate-400 font-medium">Querying database...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 border-t border-slate-100 bg-white shrink-0">
        {/* Starter Chips */}
        {messages.length === 1 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {STARTER_QUERIES.map((q, i) => (
              <button 
                key={i} 
                onClick={() => sendMessage(q)}
                className="text-[11px] font-medium px-3 py-1.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100 hover:bg-blue-100 hover:border-blue-200 transition-colors shadow-sm"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        
        <div className="relative flex items-center h-12 rounded-xl bg-slate-50 border border-slate-200 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 transition-all shadow-inner overflow-hidden">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about the data..." 
            className="w-full h-full bg-transparent border-none focus:outline-none focus:ring-0 px-4 text-sm text-slate-700 placeholder-slate-400 font-medium"
            disabled={isLoading}
          />
          <button 
            onClick={handleSendClick}
            disabled={!input.trim() || isLoading} 
            className="h-9 w-9 mr-1.5 flex items-center justify-center rounded-lg bg-blue-500 text-white cursor-pointer hover:bg-blue-600 transition-colors shadow-sm disabled:opacity-50"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
