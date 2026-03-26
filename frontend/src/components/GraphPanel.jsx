import React, { useState, useEffect, useCallback, useRef } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import axios from 'axios';
import { X } from 'lucide-react';

const NODE_COLORS = {
  Customer: '#3b82f6', // blue
  SalesOrder: '#22c55e', // green
  SalesOrderItem: '#86efac', // light green
  DeliveryHeader: '#f97316', // orange
  DeliveryItem: '#fdba74', // light orange
  BillingDocument: '#ef4444', // red
  JournalEntry: '#a855f7', // purple
  Payment: '#eab308', // yellow
  Product: '#14b8a6', // teal
  Plant: '#64748b', // grey
};

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught native crash:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', backgroundColor: '#fee2e2', color: '#991b1b', fontFamily: 'monospace', height: '100vh', width: '100vw' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 'bold', marginBottom: '10px' }}>GraphPanel Component Crashed</h2>
          <p style={{ fontWeight: 'bold' }}>{this.state.error?.toString()}</p>
          <pre style={{ marginTop: '10px', fontSize: '0.8rem', whiteSpace: 'pre-wrap' }}>{this.state.error?.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

function GraphPanelContent() {
  const [graphData, setGraphData] = useState({ nodes: [], links: [] });
  const [selectedNode, setSelectedNode] = useState(null);
  const [nodeDetails, setNodeDetails] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const containerRef = useRef(null);
  const fgRef = useRef();

  useEffect(() => {
    axios.get(`${API_URL}/api/graph`)
      .then(res => {
         setGraphData({ nodes: res.data.nodes || [], links: res.data.edges || [] });
         if (res.data.nodes && res.data.nodes.length > 0) {
            setTimeout(() => {
               handleNodeClick(res.data.nodes[Math.floor(res.data.nodes.length / 2)]);
            }, 2000);
         }
      })
      .catch(err => console.error("Error fetching initial graph:", err));
  }, []); // fixed useCallback dependency loop previously hiding here

  useEffect(() => {
    const obs = new ResizeObserver(entries => {
      if (entries[0]) {
        setDimensions({
          width: entries[0].contentRect.width,
          height: entries[0].contentRect.height
        });
      }
    });
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  const handleNodeClick = useCallback(node => {
    setSelectedNode(node);
    
    if (fgRef.current && node.x !== undefined && node.y !== undefined) {
      fgRef.current.centerAt(node.x, node.y, 1000);
      fgRef.current.zoom(8, 2000);
    }

    axios.get(`${API_URL}/api/node/${node.type}/${node.id}`)
      .then(res => setNodeDetails(res.data))
      .catch(err => console.error("Error fetching node details:", err));
  }, []);

  const handleExpandNeighbor = (neighborType, neighborId) => {
    const fullId = neighborId.startsWith(`${neighborType}_`) ? neighborId : `${neighborType}_${neighborId}`;
    
    const exists = graphData.nodes.find(n => n.id === fullId || n.id === neighborId);
    
    if (!exists) {
      axios.get(`${API_URL}/api/node/${neighborType}/${neighborId}`)
        .then(res => {
          const fetchedNodes = res.data.nodes || [];
          const fetchedLinks = res.data.edges || [];
          
          setGraphData(prev => {
            const newNodes = [...(prev.nodes || [])];
            const newLinks = [...(prev.links || [])];
            
            fetchedNodes.forEach(n => {
              if (!newNodes.find(pn => pn.id === n.id)) newNodes.push(n);
            });
            
            fetchedLinks.forEach(l => {
              const sid = typeof l.source === 'object' ? l.source.id : l.source;
              const tid = typeof l.target === 'object' ? l.target.id : l.target;
              
              const linkExists = newLinks.find(pl => {
                const psid = typeof pl.source === 'object' ? pl.source.id : pl.source;
                const ptid = typeof pl.target === 'object' ? pl.target.id : pl.target;
                return psid === sid && ptid === tid;
              });
              
              if (!linkExists) {
                newLinks.push({ source: sid, target: tid });
              }
            });
            
            return { nodes: newNodes, links: newLinks };
          });
          
          const freshNode = fetchedNodes.find(n => n.id === fullId || n.id === neighborId);
          if (freshNode) handleNodeClick(freshNode);
        })
        .catch(err => console.error("Error fetching expansion node:", err));
    } else {
       handleNodeClick(exists);
    }
  };

  return (
    <div ref={containerRef} className="w-full relative bg-slate-50 overflow-hidden" style={{ height: '100vh' }}>
      <div className="absolute top-4 left-6 bg-white/95 backdrop-blur shadow-sm border border-slate-200 px-4 py-2 rounded-md z-10">
        <h1 className="text-lg font-semibold tracking-tight text-slate-800">SAP Context Graph</h1>
        <p className="text-xs text-slate-500">Order-to-Cash End-to-End Tracing</p>
      </div>

      <ForceGraph2D
        ref={fgRef}
        width={dimensions.width}
        height={dimensions.height}
        graphData={graphData}
        nodeColor={node => NODE_COLORS[node?.type] || '#ccc'}
        nodeRelSize={6}
        nodeLabel={node => `${node?.type}: ${node?.id?.replace?.((node?.type || '') + '_', '') || node?.id}`}
        onNodeClick={handleNodeClick}
        linkColor={() => '#cbd5e1'}
        linkWidth={1.5}
      />

      {selectedNode && (
        <div className="absolute top-4 right-4 w-80 bg-white shadow-xl border border-slate-200 rounded-lg z-20 flex flex-col max-h-[90%] overflow-hidden">
          <div className="p-3 border-b border-slate-100 flex justify-between items-center bg-slate-50">
            <h3 className="font-semibold text-slate-700 text-sm truncate font-mono" title={selectedNode.id}>
              {selectedNode.id.replace(selectedNode.type + '_', '')}
            </h3>
            <button onClick={() => { setSelectedNode(null); setNodeDetails(null); }} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>
          <div className="p-4 overflow-y-auto text-sm">
            <p className="mb-2">
              <span className="font-semibold text-slate-600 block mb-1">Type:</span> 
              <span className="px-2 py-0.5 rounded text-white text-xs inline-block shadow-sm" style={{backgroundColor: NODE_COLORS[selectedNode.type] || '#ccc'}}>
                {selectedNode.type}
              </span>
            </p>
            
            {nodeDetails ? (
              <>
                <div className="mb-4">
                  <h4 className="font-semibold text-slate-700 mb-1 border-b pb-1 mt-2">Properties</h4>
                  <ul className="space-y-1 text-slate-600">
                    {Object.entries(nodeDetails.nodes.find(n => n.id === selectedNode.id)?.metadata || {}).map(([k, v]) => (
                      <li key={k} className="break-words">
                        <span className="font-medium text-xs text-slate-500">{k}:</span> {String(v)}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-700 mb-1 border-b pb-1">Neighbors</h4>
                  {nodeDetails.nodes && nodeDetails.nodes.length > 1 ? (
                     <ul className="space-y-1">
                      {nodeDetails.nodes.filter(n => n.id !== selectedNode.id).map(nb => (
                        <li key={nb.id} 
                            onClick={() => handleExpandNeighbor(nb.type, nb.id)}
                            className="cursor-pointer text-blue-500 hover:underline hover:text-blue-600 text-xs px-2 py-1.5 bg-blue-50/50 rounded mb-1 border border-blue-100/50 truncate transition-colors">
                          <span className="font-semibold text-slate-400 mr-1">[{nb.type}]</span> {nb.id.replace(nb.type + '_', '')}
                        </li>
                      ))}
                     </ul>
                  ) : <p className="text-slate-400 italic text-xs">No neighbors</p>}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-6">
                 <div className="w-5 h-5 border-2 border-slate-200 border-t-blue-500 rounded-full animate-spin mb-2"></div>
                 <p className="text-slate-400 text-xs text-center">Loading metadata...</p>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="absolute bottom-4 left-6 bg-white/95 backdrop-blur shadow-sm border border-slate-200 p-3 rounded-md z-10 w-48">
        <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 border-b border-slate-100 pb-1">Legend</h4>
        <div className="grid grid-cols-1 gap-y-2">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center text-xs text-slate-600 font-medium">
              <div className="w-2.5 h-2.5 rounded-full mr-2.5 shadow-sm" style={{ backgroundColor: color }}></div>
              {type}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
export default function GraphPanel({ highlightedIds = [] }) {
  const [graphData, setGraphData] = useState({ nodes: [], links: [] });
  const [selectedNode, setSelectedNode] = useState(null);
  const [nodeDetails, setNodeDetails] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const containerRef = useRef(null);
  const fgRef = useRef();

  useEffect(() => {
    axios.get(`${API_URL}/api/graph`)
      .then(res => {
         setGraphData({ nodes: res.data.nodes || [], links: res.data.edges || [] });
         if (res.data.nodes && res.data.nodes.length > 0) {
            setTimeout(() => {
               handleNodeClick(res.data.nodes[Math.floor(res.data.nodes.length / 2)]);
            }, 2000);
         }
      })
      .catch(err => console.error("Error fetching initial graph:", err));
  }, []); 

  useEffect(() => {
    const obs = new ResizeObserver(entries => {
      if (entries[0]) {
        setDimensions({
          width: entries[0].contentRect.width,
          height: entries[0].contentRect.height
        });
      }
    });
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  // Force continuous ticking if needed to simulate pulse, but relies on zoom/pan or manual ticks
  useEffect(() => {
    if (highlightedIds.length > 0 && fgRef.current) {
        // give it a tiny nudge so nodeCanvasObject replays continuously
        fgRef.current.d3ReheatSimulation();
    }
  }, [highlightedIds]);

  const handleNodeClick = useCallback(node => {
    setSelectedNode(node);
    
    if (fgRef.current && node.x !== undefined && node.y !== undefined) {
      fgRef.current.centerAt(node.x, node.y, 1000);
      fgRef.current.zoom(8, 2000);
    }

    axios.get(`${API_URL}/api/node/${node.type}/${node.id}`)
      .then(res => setNodeDetails(res.data))
      .catch(err => console.error("Error fetching node details:", err));
  }, []);

  const handleExpandNeighbor = (neighborType, neighborId) => {
    const fullId = neighborId.startsWith(`${neighborType}_`) ? neighborId : `${neighborType}_${neighborId}`;
    
    const exists = graphData.nodes.find(n => n.id === fullId || n.id === neighborId);
    
    if (!exists) {
      axios.get(`${API_URL}/api/node/${neighborType}/${neighborId}`)
        .then(res => {
          const fetchedNodes = res.data.nodes || [];
          const fetchedLinks = res.data.edges || [];
          
          setGraphData(prev => {
            const newNodes = [...(prev.nodes || [])];
            const newLinks = [...(prev.links || [])];
            
            fetchedNodes.forEach(n => {
              if (!newNodes.find(pn => pn.id === n.id)) newNodes.push(n);
            });
            
            fetchedLinks.forEach(l => {
              const sid = typeof l.source === 'object' ? l.source.id : l.source;
              const tid = typeof l.target === 'object' ? l.target.id : l.target;
              
              const linkExists = newLinks.find(pl => {
                const psid = typeof pl.source === 'object' ? pl.source.id : pl.source;
                const ptid = typeof pl.target === 'object' ? pl.target.id : pl.target;
                return psid === sid && ptid === tid;
              });
              
              if (!linkExists) {
                newLinks.push({ source: sid, target: tid });
              }
            });
            
            return { nodes: newNodes, links: newLinks };
          });
          
          const freshNode = fetchedNodes.find(n => n.id === fullId || n.id === neighborId);
          if (freshNode) handleNodeClick(freshNode);
        })
        .catch(err => console.error("Error fetching expansion node:", err));
    } else {
       handleNodeClick(exists);
    }
  };

  return (
    <div ref={containerRef} className="w-full relative bg-slate-50 overflow-hidden" style={{ height: '100vh' }}>
      <div className="absolute top-4 left-6 bg-white/95 backdrop-blur shadow-sm border border-slate-200 px-4 py-2 rounded-md z-10">
        <h1 className="text-lg font-semibold tracking-tight text-slate-800">SAP Context Graph</h1>
        <p className="text-xs text-slate-500">Order-to-Cash End-to-End Tracing</p>
      </div>

      <ForceGraph2D
        ref={fgRef}
        width={dimensions.width}
        height={dimensions.height}
        graphData={graphData}
        nodeColor={node => NODE_COLORS[node?.type] || '#ccc'}
        nodeRelSize={6}
        nodeLabel={node => `${node?.type}: ${node?.id?.replace?.((node?.type || '') + '_', '') || node?.id}`}
        onNodeClick={handleNodeClick}
        linkColor={() => '#cbd5e1'}
        linkWidth={1.5}
        nodeCanvasObjectMode={() => "after"}
        nodeCanvasObject={(node, ctx, globalScale) => {
            if (!highlightedIds || highlightedIds.length === 0) return;
            const isHighlighted = highlightedIds.some(id => String(node.id).includes(String(id)));
            if (!isHighlighted) return;

            // Compute dynamic pulsing radius based on high-frequency time
            const t = Date.now() / 200;
            const pulseRadius = 7 + Math.abs(Math.sin(t)) * 2.5;

            ctx.beginPath();
            ctx.arc(node.x, node.y, pulseRadius, 0, 2 * Math.PI, false);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = 'white';
            ctx.stroke();
            
            // Outer glow
            ctx.shadowBlur = 10;
            ctx.shadowColor = 'white';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.arc(node.x, node.y, pulseRadius + 1, 0, 2 * Math.PI, false);
            ctx.fill();

            // Reset shadows
            ctx.shadowBlur = 0;
        }}
      />

      {selectedNode && (
        <div className="absolute top-4 right-4 w-80 bg-white shadow-xl border border-slate-200 rounded-lg z-20 flex flex-col max-h-[90%] overflow-hidden">
          <div className="p-3 border-b border-slate-100 flex justify-between items-center bg-slate-50">
            <h3 className="font-semibold text-slate-700 text-sm truncate font-mono" title={selectedNode.id}>
              {selectedNode.id.replace(selectedNode.type + '_', '')}
            </h3>
            <button onClick={() => { setSelectedNode(null); setNodeDetails(null); }} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>
          <div className="p-4 overflow-y-auto text-sm">
            <p className="mb-2">
              <span className="font-semibold text-slate-600 block mb-1">Type:</span> 
              <span className="px-2 py-0.5 rounded text-white text-xs inline-block shadow-sm" style={{backgroundColor: NODE_COLORS[selectedNode.type] || '#ccc'}}>
                {selectedNode.type}
              </span>
            </p>
            
            {nodeDetails ? (
              <>
                <div className="mb-4">
                  <h4 className="font-semibold text-slate-700 mb-1 border-b pb-1 mt-2">Properties</h4>
                  <ul className="space-y-1 text-slate-600">
                    {Object.entries(nodeDetails.nodes.find(n => n.id === selectedNode.id)?.metadata || {}).map(([k, v]) => (
                      <li key={k} className="break-words">
                        <span className="font-medium text-xs text-slate-500">{k}:</span> {String(v)}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-700 mb-1 border-b pb-1">Neighbors</h4>
                  {nodeDetails.nodes && nodeDetails.nodes.length > 1 ? (
                     <ul className="space-y-1">
                      {nodeDetails.nodes.filter(n => n.id !== selectedNode.id).map(nb => (
                        <li key={nb.id} 
                            onClick={() => handleExpandNeighbor(nb.type, nb.id)}
                            className="cursor-pointer text-blue-500 hover:underline hover:text-blue-600 text-xs px-2 py-1.5 bg-blue-50/50 rounded mb-1 border border-blue-100/50 truncate transition-colors">
                          <span className="font-semibold text-slate-400 mr-1">[{nb.type}]</span> {nb.id.replace(nb.type + '_', '')}
                        </li>
                      ))}
                     </ul>
                  ) : <p className="text-slate-400 italic text-xs">No neighbors</p>}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-6">
                 <div className="w-5 h-5 border-2 border-slate-200 border-t-blue-500 rounded-full animate-spin mb-2"></div>
                 <p className="text-slate-400 text-xs text-center">Loading metadata...</p>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="absolute bottom-4 left-6 bg-white/95 backdrop-blur shadow-sm border border-slate-200 p-3 rounded-md z-10 w-48">
        <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3 border-b border-slate-100 pb-1">Legend</h4>
        <div className="grid grid-cols-1 gap-y-2">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center text-xs text-slate-600 font-medium">
              <div className="w-2.5 h-2.5 rounded-full mr-2.5 shadow-sm" style={{ backgroundColor: color }}></div>
              {type}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
