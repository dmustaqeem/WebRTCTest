import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Dimensions,
  Platform,
} from 'react-native';
import {
  RTCPeerConnection,
  RTCView,
  mediaDevices,
  RTCIceCandidate,
  RTCSessionDescription,
  MediaStream,
} from 'react-native-webrtc';
import { requestAllPermissions } from '../utils/permissions';
import { addPerfectNegotiation } from '../utils/webrtcPerfectNegotiation';

const { width, height } = Dimensions.get('window');

interface WebRTCBroadcasterProps {
  streamKey: string;
  serverUrl: string;
  onStreamStarted?: () => void;
  onStreamStopped?: () => void;
}

const WebRTCBroadcaster: React.FC<WebRTCBroadcasterProps> = ({
  streamKey,
  serverUrl,
  onStreamStarted,
  onStreamStopped,
}) => {
  const [isStreaming, setIsStreaming] = useState(false);
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteStreams, setRemoteStreams] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [myBroadcasterId, setMyBroadcasterId] = useState<string>('');

  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<any>(null);
  const myBroadcasterIdRef = useRef<string>(`bc-${Date.now()}-${Math.random().toString(36).slice(2,8)}`);

  const configuration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
    ],
  };

  // Helper function to add local tracks to a peer connection
  const addLocalTracks = (pc: RTCPeerConnection) => {
    const stream = localStreamRef.current;
    if (!stream) return;

    // Add tracks directly to the peer connection
    const tracks = stream.getTracks();
    if (tracks.length > 0) {
      tracks.forEach((track: any) => {
        // Guard against double-adding the same track
        if (!pc.getSenders().find(s => s.track?.id === track.id)) {
          console.log('Adding track to peer connection:', track.kind, 'Track ID:', track.id);
          pc.addTrack(track, stream);
        } else {
          console.log('Track already added to peer connection:', track.kind, 'Track ID:', track.id);
        }
      });
    }
  };

  const startStreaming = async () => {
    try {
      setError(null);
      console.log('=== Starting streaming process ===');
      console.log('Stream key:', streamKey);
      console.log('Server URL:', serverUrl);
      console.log('Platform:', Platform.OS);
      console.log('Platform version:', Platform.Version);
      
      // Check if WebRTC is available
      if (!mediaDevices || !mediaDevices.getUserMedia) {
        const errorMsg = 'WebRTC mediaDevices not available';
        console.error(errorMsg);
        setError(errorMsg);
        Alert.alert('WebRTC Error', errorMsg);
        return;
      }
      
      // Request permissions
      console.log('Requesting permissions...');
      const hasPermissions = await requestAllPermissions();
      if (!hasPermissions) {
        const errorMsg = 'Camera and microphone permissions are required';
        console.error(errorMsg);
        setError(errorMsg);
        Alert.alert('Permissions Required', errorMsg);
        return;
      }
      console.log('Permissions granted successfully');

      // Get user media with Android-specific configurations
      console.log('Getting user media...');
      let stream;
      
      // Try multiple constraint configurations for Android compatibility
      const constraintConfigs = [
        // First try: Full constraints
        {
          audio: true,
          video: {
            width: { ideal: 640, min: 320 },
            height: { ideal: 480, min: 240 },
            frameRate: { ideal: 30, min: 15 },
            facingMode: 'user',
          },
        },
        // Second try: Simplified constraints
        {
          audio: true,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: 'user',
          },
        },
        // Third try: Basic constraints
        {
          audio: true,
          video: true,
        },
        // Fourth try: Audio only (for debugging)
        {
          audio: true,
          video: false,
        },
      ];

      let mediaError: any = null;
      
      for (let i = 0; i < constraintConfigs.length; i++) {
        try {
          console.log(`Trying constraint config ${i + 1}:`, constraintConfigs[i]);
          stream = await mediaDevices.getUserMedia(constraintConfigs[i]);
          console.log(`Successfully got media stream with config ${i + 1}`);
          break;
        } catch (error) {
          console.error(`Failed with constraint config ${i + 1}:`, error);
          mediaError = error;
          if (i === constraintConfigs.length - 1) {
            // This was the last attempt
            const errorMsg = `Failed to access camera/microphone after ${constraintConfigs.length} attempts. Last error: ${mediaError instanceof Error ? mediaError.message : String(mediaError)}`;
            console.error(errorMsg);
            setError(errorMsg);
            Alert.alert('Media Error', errorMsg);
            return;
          }
        }
      }

      if (!stream) {
        const errorMsg = 'Failed to get media stream - stream is null';
        console.error(errorMsg);
        setError(errorMsg);
        Alert.alert('Media Error', errorMsg);
        return;
      }

      console.log('User media obtained successfully:', stream);
      console.log('Stream tracks:', stream.getTracks().map(track => ({ kind: track.kind, enabled: track.enabled })));
      
      // Additional Android-specific logging
      if (Platform.OS === 'android') {
        console.log('Android-specific stream info:');
        console.log('Stream ID:', stream.id);
        console.log('Stream active:', stream.active);
        stream.getTracks().forEach((track, index) => {
          console.log(`Track ${index}:`, {
            kind: track.kind,
            enabled: track.enabled,
            muted: track.muted,
            readyState: track.readyState,
          });
        });
      }
      
      setLocalStream(stream);
      localStreamRef.current = stream;

      // Connect to signaling server
      console.log('Connecting to signaling server...');
      const wsUrl = `${serverUrl}/broadcast/${streamKey}`;
      console.log('WebSocket URL:', wsUrl);
      
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      // Add connection timeout
      const connectionTimeout = setTimeout(() => {
        if (ws.readyState === WebSocket.CONNECTING) {
          console.error('WebSocket connection timeout');
          ws.close();
          const errorMsg = 'Connection timeout. Please check if the server is running and accessible.';
          setError(errorMsg);
          Alert.alert('Connection Error', errorMsg);
        }
      }, 10000); // 10 second timeout

      ws.onopen = () => {
        console.log('Connected to signaling server');
        clearTimeout(connectionTimeout);
        setIsStreaming(true);
        // Use the pre-generated broadcaster ID
        setMyBroadcasterId(myBroadcasterIdRef.current);
        console.log('Using broadcaster ID:', myBroadcasterIdRef.current);
        onStreamStarted?.();
      };

      ws.onmessage = async (event) => {
        console.log('Received message:', event.data);
        try {
          const message = JSON.parse(event.data);
          await handleSignalingMessage(message);
        } catch (parseError) {
          console.error('Failed to parse WebSocket message:', parseError);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        clearTimeout(connectionTimeout);
        const errorMsg = 'Failed to connect to server. Make sure the server is running on ' + serverUrl;
        console.error(errorMsg);
        setError(errorMsg);
        Alert.alert('Connection Error', errorMsg);
      };

      ws.onclose = (event) => {
        console.log('WebSocket connection closed:', event.code, event.reason);
        clearTimeout(connectionTimeout);
        if (!isStreaming) {
          const errorMsg = 'Connection to server failed. Please check if the server is running.';
          console.error(errorMsg);
          setError(errorMsg);
          Alert.alert('Connection Error', errorMsg);
        }
        stopStreaming();
      };

    } catch (error) {
      console.error('Start streaming error:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      const fullErrorMsg = `Failed to start streaming: ${errorMessage}`;
      console.error(fullErrorMsg);
      setError(fullErrorMsg);
      Alert.alert('Streaming Error', fullErrorMsg);
    }
  };

  const stopStreaming = () => {
    try {
      console.log('Stopping streaming...');
      
      // Close WebSocket connection
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      // Stop local stream
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track: any) => {
          console.log('Stopping track:', track.kind);
          track.stop();
        });
        setLocalStream(null);
        localStreamRef.current = null;
      }

      // Close peer connections and clean up tracks
      peerConnections.current.forEach((pc, id) => {
        console.log('Cleaning up peer connection:', id);
        // Stop all senders' tracks
        pc.getSenders().forEach(sender => {
          if (sender.track) {
            console.log('Stopping sender track:', sender.track.kind);
            sender.track.stop();
          }
        });
        pc.close();
      });
      peerConnections.current.clear();

      // Clear remote streams
      setRemoteStreams([]);

      setIsStreaming(false);
      onStreamStopped?.();
      console.log('Streaming stopped successfully');
    } catch (error) {
      console.error('Stop streaming error:', error);
    }
  };

  const handleSignalingMessage = async (message: any) => {
    try {
      console.log('Handling signaling message:', message.type);
      switch (message.type) {
        case 'viewer-joined':
          await handleViewerJoined(message.viewerId);
          break;
        case 'viewer-left':
          handleViewerLeft(message.viewerId);
          break;
        case 'broadcaster-joined':
          console.log('=== Another broadcaster joined ===');
          console.log('Broadcaster ID:', message.broadcasterId);
          console.log('My Broadcaster ID:', myBroadcasterIdRef.current);
          
          // Create peer connection for this broadcaster
          const peerConnection = new RTCPeerConnection(configuration);
          peerConnections.current.set(message.broadcasterId, peerConnection);
          console.log('Created peer connection for broadcaster:', message.broadcasterId);
          
          // Add local tracks
          if (localStreamRef.current) {
            addLocalTracks(peerConnection);
            console.log('Added local tracks to peer connection');
          }
          
          // Set up Perfect Negotiation - use the ref for deterministic politeness
          const isPolite = myBroadcasterIdRef.current > message.broadcasterId;
          console.log('Perfect Negotiation - isPolite:', isPolite, 'myId:', myBroadcasterIdRef.current, 'theirId:', message.broadcasterId);
          
          // Add signaling state change logging
          (peerConnection as any).addEventListener('signalingstatechange', () => {
            console.log('[PN] Signaling state change for broadcaster', message.broadcasterId, ':', peerConnection.signalingState);
          });
          
          // Add connection state change logging
          (peerConnection as any).addEventListener('connectionstatechange', () => {
            console.log('[PN] Connection state change for broadcaster', message.broadcasterId, ':', peerConnection.connectionState);
          });
          
          const handlePN = addPerfectNegotiation(
            peerConnection,
            (msg) => {
              console.log('Perfect Negotiation sending message:', msg.type, 'to broadcaster:', message.broadcasterId);
              if (wsRef.current) {
                wsRef.current.send(JSON.stringify({ ...msg, broadcasterId: message.broadcasterId }));
              }
            },
            isPolite
          );
          
          // Handle incoming tracks
          (peerConnection as any).addEventListener('track', (event: any) => {
            console.log('=== Received track from broadcaster ===');
            console.log('Broadcaster ID:', message.broadcasterId);
            console.log('Track kind:', event.track.kind);
            
            const stream = event.streams[0];
            if (stream) {
              console.log('Stream found, waiting for track to unmute');
              
              // Wait for track to unmute before adding to remote streams
              event.track.onunmute = () => {
                console.log('Track unmuted, adding to remote streams:', event.track.kind);
                setRemoteStreams(prev => {
                  if (prev.find(p => p.id === message.broadcasterId)) return prev;
                  return [...prev, { id: message.broadcasterId, stream }];
                });
              };
            } else {
              console.error('No stream found in track event!');
            }
          });
          
          // Store the handler for incoming messages
          (peerConnection as any).handlePN = handlePN;
          console.log('Perfect Negotiation handler stored for broadcaster:', message.broadcasterId);
          break;
        case 'broadcaster-left':
          handleBroadcasterLeft(message.broadcasterId);
          break;
        case 'cohost-offer':
          await handlePerfectNegotiationMessage(message);
          break;
        case 'broadcaster-offer':
          await handlePerfectNegotiationMessage(message);
          break;
        case 'broadcaster-answer':
          await handlePerfectNegotiationMessage(message);
          break;
        case 'offer':
          // Only use Perfect Negotiation for broadcaster-to-broadcaster communication
          if (message.broadcasterId) {
            await handlePerfectNegotiationMessage(message);
          } else {
            console.log('Ignoring offer - not from broadcaster');
          }
          break;
        case 'answer':
          // Route to appropriate handler based on message type
          if (message.broadcasterId) {
            await handlePerfectNegotiationMessage(message);
          } else if (message.viewerId) {
            await handleViewerMessage(message);
          } else {
            console.log('Ignoring answer - unknown source');
          }
          break;
        case 'ice-candidate':
          // Route to appropriate handler based on message type
          if (message.broadcasterId) {
            await handlePerfectNegotiationMessage(message);
          } else if (message.viewerId) {
            await handleViewerMessage(message);
          } else {
            console.log('Ignoring ice-candidate - unknown source');
          }
          break;
        case 'request-offer':
          // No longer needed with Perfect Negotiation
          console.log('Ignoring request-offer - using Perfect Negotiation');
          break;
        default:
          console.log('Unknown message type:', message.type);
      }
    } catch (error) {
      console.error('Handle signaling message error:', error);
    }
  };

  const handlePerfectNegotiationMessage = async (message: any) => {
    try {
      const broadcasterId = message.broadcasterId || message.coHostId || message.viewerId;
      const peerConnection = peerConnections.current.get(broadcasterId);

      if (!peerConnection) {
        console.error('Peer connection not found for message:', message.type, broadcasterId);
        return;
      }

      console.log('Perfect Negotiation handling message:', message.type, 'for broadcaster:', broadcasterId);
      console.log('Current signaling state:', peerConnection.signalingState);
      console.log('Local description set:', !!peerConnection.localDescription);
      console.log('Remote description set:', !!peerConnection.remoteDescription);

      // Use the stored Perfect Negotiation handler
      const handlePN = (peerConnection as any).handlePN;
      if (handlePN) {
        await handlePN(message);
      } else {
        console.error('Perfect Negotiation handler not found for peer connection:', broadcasterId);
      }
    } catch (error) {
      console.error('Handle perfect negotiation message error:', error);
    }
  };

  const handleViewerMessage = async (message: any) => {
    try {
      const viewerId = message.viewerId;
      const peerConnection = peerConnections.current.get(viewerId);

      if (!peerConnection) {
        console.error('Peer connection not found for viewer message:', message.type, viewerId);
        return;
      }

      switch (message.type) {
        case 'answer':
          await peerConnection.setRemoteDescription(
            new RTCSessionDescription({
              type: 'answer',
              sdp: message.sdp,
            })
          );
          break;
        case 'ice-candidate':
          if (message.candidate) {
            await peerConnection.addIceCandidate(
              new RTCIceCandidate(message.candidate)
            ).catch(() => {
              /* ignore if we have no remote description yet */
            });
          }
          break;
        default:
          console.log('Unknown viewer message type:', message.type);
      }
    } catch (error) {
      console.error('Handle viewer message error:', error);
    }
  };

  const handleViewerJoined = async (viewerId: string) => {
    try {
      console.log('Viewer joined:', viewerId);
      const peerConnection = new RTCPeerConnection(configuration);
      peerConnections.current.set(viewerId, peerConnection);

      // Add local stream tracks
      if (localStreamRef.current) {
        addLocalTracks(peerConnection);
      }

      // Handle ICE candidates
      (peerConnection as any).addEventListener('icecandidate', (event: any) => {
        if (event.candidate && wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'ice-candidate',
            candidate: event.candidate,
            viewerId,
          }));
        }
      });

      // Create offer
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);

      if (wsRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'offer',
          sdp: offer.sdp,
          viewerId,
        }));
      }
    } catch (error) {
      console.error('Handle viewer joined error:', error);
    }
  };

  const handleViewerLeft = (viewerId: string) => {
    console.log('Viewer left:', viewerId);
    const peerConnection = peerConnections.current.get(viewerId);
    if (peerConnection) {
      // Stop all senders' tracks
      peerConnection.getSenders().forEach(sender => {
        if (sender.track) {
          sender.track.stop();
        }
      });
      peerConnection.close();
      peerConnections.current.delete(viewerId);
      console.log('Cleaned up peer connection for viewer:', viewerId);
    }
  };

  const handleBroadcasterLeft = (broadcasterId: string) => {
    console.log('Broadcaster left:', broadcasterId);
    const peerConnection = peerConnections.current.get(broadcasterId);
    if (peerConnection) {
      // Stop all senders' tracks
      peerConnection.getSenders().forEach(sender => {
        if (sender.track) {
          sender.track.stop();
        }
      });
      peerConnection.close();
      peerConnections.current.delete(broadcasterId);
      console.log('Cleaned up peer connection for broadcaster:', broadcasterId);
    }
    
    // Remove remote stream
    setRemoteStreams(prev => prev.filter(stream => stream.id !== broadcasterId));
  };

  useEffect(() => {
    return () => {
      stopStreaming();
    };
  }, []);

  return (
    <View style={styles.container}>
      {/* Show all streams in grid layout */}
      <View style={styles.streamsContainer}>
        {/* Local stream */}
        {localStream && (
          <View style={styles.streamItem}>
            {(() => {
              const localStreamURL = localStream.toURL();
              console.log('Local stream URL:', localStreamURL);
              console.log('Local stream active:', localStream.active);
              return (
                <RTCView
                  streamURL={localStreamURL}
                  style={styles.videoStream}
                  objectFit="cover"
                />
              );
            })()}
            <View style={styles.streamLabel}>
              <Text style={styles.streamLabelText}>You</Text>
            </View>
          </View>
        )}
        
        {/* Remote streams from other broadcasters */}
        {remoteStreams.map((remoteStream) => {
          const streamURL = remoteStream.stream.toURL();
          
          // Only render if stream is active and has tracks
          if (!remoteStream.stream.active || remoteStream.stream.getTracks().length === 0) {
            return null;
          }
          
          return (
            <View key={remoteStream.id} style={styles.streamItem}>
              <RTCView
                streamURL={streamURL}
                style={styles.videoStream}
                objectFit="cover"
                mirror={false}
              />
              <View style={styles.streamLabel}>
                <Text style={styles.streamLabelText}>Broadcaster {remoteStream.id.slice(-4)}</Text>
              </View>
            </View>
          );
        })}
      </View>
      
      {/* Debug info */}
      <View style={styles.debugContainer}>
        <Text style={styles.debugText}>
          Local Stream: {localStream ? 'Yes' : 'No'}
        </Text>
        <Text style={styles.debugText}>
          Remote Streams: {remoteStreams.length}
        </Text>
        <Text style={styles.debugText}>
          Total Streams: {localStream ? 1 : 0} + {remoteStreams.length} = {localStream ? 1 : 0 + remoteStreams.length}
        </Text>
      </View>

      <View style={styles.controls}>
        <TouchableOpacity
          style={[styles.button, isStreaming ? styles.stopButton : styles.startButton]}
          onPress={isStreaming ? stopStreaming : startStreaming}
        >
          <Text style={styles.buttonText}>
            {isStreaming ? 'Stop Streaming' : 'Start Streaming'}
          </Text>
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.statusContainer}>
        <Text style={styles.statusText}>
          Status: {isStreaming ? 'Streaming' : 'Not Streaming'}
        </Text>
        <Text style={styles.statusText}>
          Viewers: {peerConnections.current.size}
        </Text>
        <Text style={styles.statusText}>
          Other Broadcasters: {remoteStreams.length}
        </Text>
        {remoteStreams.map((stream, index) => (
          <Text key={stream.id} style={styles.statusText}>
            Broadcaster {index + 1}: {stream.id.slice(-8)}
          </Text>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  streamsContainer: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 5,
  },
  streamItem: {
    margin: 5,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    width: width * 0.45,
    height: height * 0.4,
    backgroundColor: '#333', // Add background to see the container
    borderWidth: 2,
    borderColor: '#666', // Add border to see the boundaries
  },
  videoStream: {
    flex: 1,
    borderRadius: 10,
  },
  streamLabel: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  streamLabelText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  controls: {
    position: 'absolute',
    bottom: 100,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  button: {
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 25,
    minWidth: 150,
    alignItems: 'center',
  },
  startButton: {
    backgroundColor: '#4CAF50',
  },
  stopButton: {
    backgroundColor: '#F44336',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  errorContainer: {
    position: 'absolute',
    top: 50,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(244, 67, 54, 0.9)',
    padding: 15,
    borderRadius: 8,
  },
  errorText: {
    color: '#fff',
    textAlign: 'center',
    fontSize: 14,
  },
  statusContainer: {
    position: 'absolute',
    top: 20,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    padding: 10,
    borderRadius: 8,
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    marginBottom: 5,
  },
  debugContainer: {
    position: 'absolute',
    top: 20,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    padding: 10,
    borderRadius: 8,
  },
  debugText: {
    color: '#fff',
    fontSize: 12,
  },
});

export default WebRTCBroadcaster; 