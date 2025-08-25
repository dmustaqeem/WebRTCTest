const WebSocket = require('ws');
const http = require('http');
const url = require('url');

const server = http.createServer();
const wss = new WebSocket.Server({ server });

// Store active connections
const broadcasters = new Map(); // streamKey -> Set of broadcaster WebSocket connections
const viewers = new Map(); // streamKey -> Set of viewer WebSocket connections
const coHosts = new Map(); // streamKey -> Set of co-host WebSocket connections

wss.on('connection', (ws, req) => {
  const { pathname } = url.parse(req.url);
  const pathParts = pathname.split('/').filter(Boolean);
  
  if (pathParts.length < 2) {
    ws.close(1000, 'Invalid path');
    return;
  }

  const [action, streamKey] = pathParts;
  
  if (action === 'broadcast') {
    handleBroadcasterConnection(ws, streamKey);
  } else if (action === 'view') {
    handleViewerConnection(ws, streamKey);
  } else if (action === 'cohost') {
    handleCoHostConnection(ws, streamKey);
  } else {
    ws.close(1000, 'Invalid action');
  }
});

function handleBroadcasterConnection(ws, streamKey) {
  console.log(`Broadcaster connected to stream: ${streamKey}`);
  
  // Initialize stream if it doesn't exist
  if (!broadcasters.has(streamKey)) {
    broadcasters.set(streamKey, new Set());
  }
  if (!viewers.has(streamKey)) {
    viewers.set(streamKey, new Set());
  }
  if (!coHosts.has(streamKey)) {
    coHosts.set(streamKey, new Set());
  }
  
  // Add broadcaster to the stream
  broadcasters.get(streamKey).add(ws);
  
  // Generate unique broadcaster ID
  const broadcasterId = `broadcaster-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  ws.broadcasterId = broadcasterId;
  
  // Notify existing viewers about new broadcaster
  const existingViewers = viewers.get(streamKey);
  if (existingViewers && existingViewers.size > 0) {
    existingViewers.forEach(viewerWs => {
      if (viewerWs.readyState === WebSocket.OPEN) {
        viewerWs.send(JSON.stringify({
          type: 'broadcaster-joined',
          streamKey,
          broadcasterId,
        }));
      }
    });
  }
  
  // Notify existing broadcasters about new broadcaster
  const existingBroadcasters = broadcasters.get(streamKey);
  if (existingBroadcasters && existingBroadcasters.size > 1) { // More than 1 because we just added this one
    existingBroadcasters.forEach(broadcasterWs => {
      if (broadcasterWs !== ws && broadcasterWs.readyState === WebSocket.OPEN) {
        broadcasterWs.send(JSON.stringify({
          type: 'broadcaster-joined',
          streamKey,
          broadcasterId,
        }));
      }
    });
  }
  
  // Notify existing co-hosts about new broadcaster
  const existingCoHosts = coHosts.get(streamKey);
  if (existingCoHosts && existingCoHosts.size > 0) {
    existingCoHosts.forEach(coHostWs => {
      if (coHostWs.readyState === WebSocket.OPEN) {
        coHostWs.send(JSON.stringify({
          type: 'broadcaster-joined',
          streamKey,
          broadcasterId,
        }));
      }
    });
  }
  
  // Notify new broadcaster about existing broadcasters
  if (existingBroadcasters && existingBroadcasters.size > 1) { // More than 1 because we just added this one
    existingBroadcasters.forEach(broadcasterWs => {
      if (broadcasterWs !== ws && broadcasterWs.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'broadcaster-joined',
          streamKey,
          broadcasterId: broadcasterWs.broadcasterId,
        }));
      }
    });
  }
  
  // Handle broadcaster messages
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);
      handleBroadcasterMessage(ws, streamKey, message);
    } catch (error) {
      console.error('Error parsing broadcaster message:', error);
    }
  });
  
  // Handle broadcaster disconnect
  ws.on('close', () => {
    console.log(`Broadcaster disconnected from stream: ${streamKey}`);
    const streamBroadcasters = broadcasters.get(streamKey);
    if (streamBroadcasters) {
      streamBroadcasters.delete(ws);
      
      // Notify viewers and co-hosts about broadcaster leaving
      const streamViewers = viewers.get(streamKey);
      const streamCoHosts = coHosts.get(streamKey);
      
      if (streamViewers) {
        streamViewers.forEach(viewerWs => {
          if (viewerWs.readyState === WebSocket.OPEN) {
            viewerWs.send(JSON.stringify({
              type: 'broadcaster-left',
              streamKey,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      
      if (streamCoHosts) {
        streamCoHosts.forEach(coHostWs => {
          if (coHostWs.readyState === WebSocket.OPEN) {
            coHostWs.send(JSON.stringify({
              type: 'broadcaster-left',
              streamKey,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      
      // If no more broadcasters, notify viewers
      if (streamBroadcasters.size === 0) {
        if (streamViewers) {
          streamViewers.forEach(viewerWs => {
            if (viewerWs.readyState === WebSocket.OPEN) {
              viewerWs.send(JSON.stringify({
                type: 'stream-ended',
                streamKey,
              }));
            }
          });
        }
      }
    }
  });
  
  // Notify broadcaster about existing viewers and co-hosts
  const currentViewers = viewers.get(streamKey);
  const currentCoHosts = coHosts.get(streamKey);
  
  if (currentViewers && currentViewers.size > 0) {
    ws.send(JSON.stringify({
      type: 'viewers-count',
      count: currentViewers.size,
    }));
  }
  
  if (currentCoHosts && currentCoHosts.size > 0) {
    ws.send(JSON.stringify({
      type: 'cohosts-count',
      count: currentCoHosts.size,
    }));
  }
}

function handleCoHostConnection(ws, streamKey) {
  console.log(`Co-host connected to stream: ${streamKey}`);
  
  // Initialize stream if it doesn't exist
  if (!coHosts.has(streamKey)) {
    coHosts.set(streamKey, new Set());
  }
  if (!broadcasters.has(streamKey)) {
    broadcasters.set(streamKey, new Set());
  }
  if (!viewers.has(streamKey)) {
    viewers.set(streamKey, new Set());
  }
  
  // Add co-host to the stream
  coHosts.get(streamKey).add(ws);
  
  // Generate unique co-host ID
  const coHostId = `cohost-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  ws.coHostId = coHostId;
  
  // Notify existing broadcasters about new co-host
  const streamBroadcasters = broadcasters.get(streamKey);
  if (streamBroadcasters && streamBroadcasters.size > 0) {
    streamBroadcasters.forEach(broadcasterWs => {
      if (broadcasterWs.readyState === WebSocket.OPEN) {
        broadcasterWs.send(JSON.stringify({
          type: 'cohost-joined',
          coHostId,
          streamKey,
        }));
      }
    });
  }
  
  // Notify existing co-hosts about new co-host
  const existingCoHosts = coHosts.get(streamKey);
  if (existingCoHosts && existingCoHosts.size > 1) { // More than 1 because we just added this one
    existingCoHosts.forEach(coHostWs => {
      if (coHostWs !== ws && coHostWs.readyState === WebSocket.OPEN) {
        coHostWs.send(JSON.stringify({
          type: 'cohost-joined',
          coHostId,
          streamKey,
        }));
      }
    });
  }
  
  // Handle co-host messages
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);
      handleCoHostMessage(ws, streamKey, message);
    } catch (error) {
      console.error('Error parsing co-host message:', error);
    }
  });
  
  // Handle co-host disconnect
  ws.on('close', () => {
    console.log(`Co-host disconnected from stream: ${streamKey}`);
    const streamCoHosts = coHosts.get(streamKey);
    if (streamCoHosts) {
      streamCoHosts.delete(ws);
      
      // Notify broadcasters about co-host leaving
      if (streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN) {
            broadcasterWs.send(JSON.stringify({
              type: 'cohost-left',
              coHostId: ws.coHostId,
              streamKey,
            }));
          }
        });
      }
      
      // Notify other co-hosts about co-host leaving
      streamCoHosts.forEach(coHostWs => {
        if (coHostWs.readyState === WebSocket.OPEN) {
          coHostWs.send(JSON.stringify({
            type: 'cohost-left',
            coHostId: ws.coHostId,
            streamKey,
          }));
        }
      });
    }
  });
  
  // Notify co-host about existing broadcasters and other co-hosts
  if (streamBroadcasters && streamBroadcasters.size > 0) {
    ws.send(JSON.stringify({
      type: 'broadcasters-count',
      count: streamBroadcasters.size,
    }));
  }
  
  const streamCoHosts = coHosts.get(streamKey);
  if (streamCoHosts && streamCoHosts.size > 1) { // More than 1 because we just added this one
    ws.send(JSON.stringify({
      type: 'cohosts-count',
      count: streamCoHosts.size - 1, // Exclude self
    }));
  }
}

function handleViewerConnection(ws, streamKey) {
  console.log(`Viewer connected to stream: ${streamKey}`);
  
  // Initialize stream if it doesn't exist
  if (!viewers.has(streamKey)) {
    viewers.set(streamKey, new Set());
  }
  if (!broadcasters.has(streamKey)) {
    broadcasters.set(streamKey, new Set());
  }
  if (!coHosts.has(streamKey)) {
    coHosts.set(streamKey, new Set());
  }
  
  // Add viewer to the stream
  viewers.get(streamKey).add(ws);
  
  // Generate unique viewer ID
  const viewerId = `viewer-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  ws.viewerId = viewerId;
  
  // Notify existing broadcasters about new viewer
  const streamBroadcasters = broadcasters.get(streamKey);
  const streamCoHosts = coHosts.get(streamKey);
  
  if (streamBroadcasters && streamBroadcasters.size > 0) {
    streamBroadcasters.forEach(broadcasterWs => {
      if (broadcasterWs.readyState === WebSocket.OPEN) {
        broadcasterWs.send(JSON.stringify({
          type: 'viewer-joined',
          viewerId,
          streamKey,
        }));
      }
    });
  }
  
  if (streamCoHosts && streamCoHosts.size > 0) {
    streamCoHosts.forEach(coHostWs => {
      if (coHostWs.readyState === WebSocket.OPEN) {
        coHostWs.send(JSON.stringify({
          type: 'viewer-joined',
          viewerId,
          streamKey,
        }));
      }
    });
  }
  
  // Notify viewer about existing broadcasters and request offers
  if (streamBroadcasters && streamBroadcasters.size > 0) {
    streamBroadcasters.forEach(broadcasterWs => {
      if (broadcasterWs.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'broadcaster-joined',
          streamKey,
          broadcasterId: broadcasterWs.broadcasterId,
        }));
      }
    });
  }
  
  // Notify viewer about existing co-hosts and request offers
  if (streamCoHosts && streamCoHosts.size > 0) {
    streamCoHosts.forEach(coHostWs => {
      if (coHostWs.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'cohost-joined',
          streamKey,
          coHostId: coHostWs.coHostId,
        }));
      }
    });
  }
  
  // Handle viewer messages
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);
      handleViewerMessage(ws, streamKey, message);
    } catch (error) {
      console.error('Error parsing viewer message:', error);
    }
  });
  
  // Handle viewer disconnect
  ws.on('close', () => {
    console.log(`Viewer disconnected from stream: ${streamKey}`);
    const streamViewers = viewers.get(streamKey);
    if (streamViewers) {
      streamViewers.delete(ws);
      
      // Notify broadcasters and co-hosts about viewer leaving
      if (streamBroadcasters && ws.viewerId) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN) {
            broadcasterWs.send(JSON.stringify({
              type: 'viewer-left',
              viewerId: ws.viewerId,
              streamKey,
            }));
          }
        });
      }
      
      if (streamCoHosts && ws.viewerId) {
        streamCoHosts.forEach(coHostWs => {
          if (coHostWs.readyState === WebSocket.OPEN) {
            coHostWs.send(JSON.stringify({
              type: 'viewer-left',
              viewerId: ws.viewerId,
              streamKey,
            }));
          }
        });
      }
    }
  });
}

function handleBroadcasterMessage(ws, streamKey, message) {
  const streamViewers = viewers.get(streamKey);
  const streamCoHosts = coHosts.get(streamKey);
  const streamBroadcasters = broadcasters.get(streamKey);
  
  switch (message.type) {
    case 'offer':
      // Forward offer to all other broadcasters (Perfect Negotiation)
      if (streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs !== ws && broadcasterWs.readyState === WebSocket.OPEN) {
            broadcasterWs.send(JSON.stringify({
              type: 'offer',
              sdp: message.sdp,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      
      // Also forward to viewers
      if (streamViewers) {
        streamViewers.forEach(viewerWs => {
          if (viewerWs.readyState === WebSocket.OPEN) {
            viewerWs.send(JSON.stringify({
              type: 'offer',
              sdp: message.sdp,
              streamId: streamKey,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      break;
      
    case 'answer':
      // Forward answer to all other broadcasters (Perfect Negotiation)
      if (streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs !== ws && broadcasterWs.readyState === WebSocket.OPEN) {
            broadcasterWs.send(JSON.stringify({
              type: 'answer',
              sdp: message.sdp,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      break;
      
    case 'ice-candidate':
      // Forward ICE candidate to all other broadcasters (Perfect Negotiation)
      if (streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs !== ws && broadcasterWs.readyState === WebSocket.OPEN) {
            broadcasterWs.send(JSON.stringify({
              type: 'ice-candidate',
              candidate: message.candidate,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      
      // Also forward to viewers if viewerId is specified
      if (message.viewerId && streamViewers) {
        streamViewers.forEach(viewerWs => {
          if (viewerWs.readyState === WebSocket.OPEN && viewerWs.viewerId === message.viewerId) {
            viewerWs.send(JSON.stringify({
              type: 'ice-candidate',
              candidate: message.candidate,
              streamId: streamKey,
              broadcasterId: ws.broadcasterId,
            }));
          }
        });
      }
      break;
      
    case 'request-offer':
      // No longer needed with Perfect Negotiation
      console.log('Ignoring request-offer - using Perfect Negotiation');
      break;
      
    default:
      console.log('Unknown broadcaster message type:', message.type);
  }
}

function handleCoHostMessage(ws, streamKey, message) {
  const streamBroadcasters = broadcasters.get(streamKey);
  const streamCoHosts = coHosts.get(streamKey);
  const streamViewers = viewers.get(streamKey);
  
  switch (message.type) {
    case 'offer':
      // Forward offer to ALL viewers (not just the specific viewer)
      if (streamViewers) {
        streamViewers.forEach(viewerWs => {
          if (viewerWs.readyState === WebSocket.OPEN) {
            viewerWs.send(JSON.stringify({
              type: 'offer',
              sdp: message.sdp,
              streamId: streamKey,
              coHostId: ws.coHostId,
            }));
          }
        });
      }
      break;
      
    case 'ice-candidate':
      // Forward ICE candidate to ALL viewers (not just the specific viewer)
      if (streamViewers) {
        streamViewers.forEach(viewerWs => {
          if (viewerWs.readyState === WebSocket.OPEN) {
            viewerWs.send(JSON.stringify({
              type: 'ice-candidate',
              candidate: message.candidate,
              streamId: streamKey,
              coHostId: ws.coHostId,
            }));
          }
        });
      }
      break;
      
    case 'broadcaster-offer':
      // Forward co-host offer to specific broadcaster
      if (streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN && broadcasterWs.broadcasterId === message.broadcasterId) {
            broadcasterWs.send(JSON.stringify({
              type: 'cohost-offer',
              sdp: message.sdp,
              coHostId: ws.coHostId,
            }));
          }
        });
      }
      break;
      
    case 'cohost-offer':
      // Forward co-host offer to other co-hosts and broadcasters
      if (streamCoHosts) {
        streamCoHosts.forEach(coHostWs => {
          if (coHostWs !== ws && coHostWs.readyState === WebSocket.OPEN) {
            coHostWs.send(JSON.stringify({
              type: 'cohost-offer',
              sdp: message.sdp,
              coHostId: ws.coHostId,
            }));
          }
        });
      }
      
      if (streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN) {
            broadcasterWs.send(JSON.stringify({
              type: 'cohost-offer',
              sdp: message.sdp,
              coHostId: ws.coHostId,
            }));
          }
        });
      }
      break;
      
    case 'request-offer':
      // Handle request for offer from viewer
      if (streamViewers) {
        streamViewers.forEach(viewerWs => {
          if (viewerWs.readyState === WebSocket.OPEN && viewerWs.viewerId === message.viewerId) {
            // Send viewer-joined message to trigger offer creation
            ws.send(JSON.stringify({
              type: 'viewer-joined',
              viewerId: message.viewerId,
              streamKey,
            }));
          }
        });
      }
      break;
      
    default:
      console.log('Unknown co-host message type:', message.type);
  }
}

function handleViewerMessage(ws, streamKey, message) {
  const streamBroadcasters = broadcasters.get(streamKey);
  const streamCoHosts = coHosts.get(streamKey);
  
  switch (message.type) {
    case 'answer':
      // Forward answer to specific broadcaster or co-host
      if (message.broadcasterId && streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN && broadcasterWs.broadcasterId === message.broadcasterId) {
            broadcasterWs.send(JSON.stringify({
              type: 'answer',
              sdp: message.sdp,
              viewerId: ws.viewerId,
            }));
          }
        });
      } else if (message.coHostId && streamCoHosts) {
        streamCoHosts.forEach(coHostWs => {
          if (coHostWs.readyState === WebSocket.OPEN && coHostWs.coHostId === message.coHostId) {
            coHostWs.send(JSON.stringify({
              type: 'answer',
              sdp: message.sdp,
              viewerId: ws.viewerId,
            }));
          }
        });
      }
      break;
      
    case 'ice-candidate':
      // Forward ICE candidate to specific broadcaster or co-host
      if (message.broadcasterId && streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN && broadcasterWs.broadcasterId === message.broadcasterId) {
            broadcasterWs.send(JSON.stringify({
              type: 'ice-candidate',
              candidate: message.candidate,
              viewerId: ws.viewerId,
            }));
          }
        });
      } else if (message.coHostId && streamCoHosts) {
        streamCoHosts.forEach(coHostWs => {
          if (coHostWs.readyState === WebSocket.OPEN && coHostWs.coHostId === message.coHostId) {
            coHostWs.send(JSON.stringify({
              type: 'ice-candidate',
              candidate: message.candidate,
              viewerId: ws.viewerId,
            }));
          }
        });
      }
      break;
      
    case 'request-offer':
      // Handle request for offer from broadcaster or co-host
      if (message.broadcasterId && streamBroadcasters) {
        streamBroadcasters.forEach(broadcasterWs => {
          if (broadcasterWs.readyState === WebSocket.OPEN && broadcasterWs.broadcasterId === message.broadcasterId) {
            broadcasterWs.send(JSON.stringify({
              type: 'viewer-joined',
              viewerId: ws.viewerId,
              streamKey,
            }));
          }
        });
      } else if (message.coHostId && streamCoHosts) {
        streamCoHosts.forEach(coHostWs => {
          if (coHostWs.readyState === WebSocket.OPEN && coHostWs.coHostId === message.coHostId) {
            coHostWs.send(JSON.stringify({
              type: 'viewer-joined',
              viewerId: ws.viewerId,
              streamKey,
            }));
          }
        });
      }
      break;
      
    default:
      console.log('Unknown viewer message type:', message.type);
  }
}

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`Signaling server running on port ${PORT}`);
  console.log(`WebSocket server ready for connections`);
  console.log(`Supports: broadcast, view, cohost`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down signaling server...');
  server.close(() => {
    console.log('Signaling server stopped');
    process.exit(0);
  });
}); 