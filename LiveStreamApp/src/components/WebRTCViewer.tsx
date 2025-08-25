import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  ScrollView,
} from 'react-native';
import {
  RTCPeerConnection,
  RTCView,
  RTCIceCandidate,
  RTCSessionDescription,
} from 'react-native-webrtc';

const { width, height } = Dimensions.get('window');

interface Stream {
  id: string;
  stream: any;
  peerConnection: RTCPeerConnection;
  broadcasterId?: string;
  coHostId?: string;
  isCoHost?: boolean;
}

interface WebRTCViewerProps {
  streamKey: string;
  serverUrl: string;
  onStreamReceived?: (streamId: string) => void;
  onStreamEnded?: (streamId: string) => void;
}

const WebRTCViewer: React.FC<WebRTCViewerProps> = ({
  streamKey,
  serverUrl,
  onStreamReceived,
  onStreamEnded,
}) => {
  const [streams, setStreams] = useState<Stream[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pendingIceCandidates = useRef<Map<string, any[]>>(new Map());

  const configuration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
    ],
  };

  const connectToStream = () => {
    try {
      setError(null);
      
      const ws = new WebSocket(`${serverUrl}/view/${streamKey}`);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('Connected to signaling server as viewer');
        setIsConnected(true);
      };

      ws.onmessage = async (event) => {
        try {
          const message = JSON.parse(event.data);
          await handleSignalingMessage(message);
        } catch (parseError) {
          console.error('Failed to parse WebSocket message:', parseError);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        setError('Failed to connect to server');
      };

      ws.onclose = () => {
        console.log('WebSocket connection closed');
        setIsConnected(false);
      };

    } catch (error) {
      console.error('Connect to stream error:', error);
      setError('Failed to connect to stream');
    }
  };

  const disconnectFromStream = () => {
    try {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      // Close all peer connections
      streams.forEach((stream) => {
        stream.peerConnection.close();
      });

      setStreams([]);
      setIsConnected(false);
      
      // Clear pending ICE candidates
      pendingIceCandidates.current.clear();
    } catch (error) {
      console.error('Disconnect from stream error:', error);
    }
  };

  const handleSignalingMessage = async (message: any) => {
    try {
      console.log('Handling signaling message:', message.type);
      switch (message.type) {
        case 'offer':
          await handleOffer(message);
          break;
        case 'ice-candidate':
          await handleIceCandidate(message);
          break;
        case 'stream-ended':
          handleStreamEnded(message.streamId);
          break;
        case 'broadcaster-joined':
          console.log('Broadcaster joined:', message.broadcasterId);
          // No need to request offer - broadcaster will send one immediately
          break;
        case 'broadcaster-left':
          handleStreamEnded(message.broadcasterId);
          break;
        case 'cohost-joined':
          console.log('Co-host joined:', message.coHostId);
          // No need to request offer - co-host will send one immediately
          break;
        case 'cohost-left':
          handleStreamEnded(message.coHostId);
          break;
        default:
          console.log('Unknown message type:', message.type);
      }
    } catch (error) {
      console.error('Handle signaling message error:', error);
    }
  };

  const handleOffer = async (message: any) => {
    try {
      console.log('=== Viewer: Received offer ===');
      console.log('Message:', message);
      console.log('Broadcaster ID:', message.broadcasterId);
      console.log('Co-Host ID:', message.coHostId);
      console.log('Stream ID:', message.streamId);
      
      const streamId = message.broadcasterId || message.coHostId || message.streamId || `stream-${Date.now()}`;
      console.log('Determined stream ID:', streamId);
      
      // Check if we already have a stream with this ID
      const existingStream = streams.find(s => s.id === streamId);
      if (existingStream) {
        console.log('Stream already exists, updating:', streamId);
        return;
      }
      
      console.log('Creating new peer connection for stream:', streamId);
      const peerConnection = new RTCPeerConnection(configuration);
      
      // Handle incoming tracks
      (peerConnection as any).addEventListener('track', (event: any) => {
        console.log('=== Viewer: Received track ===');
        console.log('Stream ID:', streamId);
        console.log('Track:', event.track);
        console.log('Track kind:', event.track.kind);
        console.log('Track enabled:', event.track.enabled);
        console.log('Streams:', event.streams);
        
        const stream = event.streams[0];
        
        if (stream) {
          console.log('Stream found, creating new stream object');
          const newStream: Stream = {
            id: streamId,
            stream,
            peerConnection,
            broadcasterId: message.broadcasterId,
            coHostId: message.coHostId,
            isCoHost: !!message.coHostId,
          };
          
          setStreams(prev => {
            // Check if stream already exists
            const exists = prev.find(s => s.id === streamId);
            if (exists) {
              console.log('Stream already exists, updating:', streamId);
              return prev.map(s => s.id === streamId ? newStream : s);
            } else {
              console.log('Adding new stream:', streamId);
              return [...prev, newStream];
            }
          });
          onStreamReceived?.(newStream.id);
        } else {
          console.error('No stream found in track event!');
        }
      });

      // Handle ICE candidates
      (peerConnection as any).addEventListener('icecandidate', (event: any) => {
        if (event.candidate && wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'ice-candidate',
            candidate: event.candidate,
            streamId: streamId,
            broadcasterId: message.broadcasterId,
            coHostId: message.coHostId,
          }));
        }
      });

      // Set remote description
      await peerConnection.setRemoteDescription(
        new RTCSessionDescription({
          type: 'offer',
          sdp: message.sdp,
        })
      );

      // Process any pending ICE candidates for this stream
      const pendingCandidates = pendingIceCandidates.current.get(streamId);
      if (pendingCandidates) {
        console.log('Processing pending ICE candidates for stream:', streamId, pendingCandidates.length);
        for (const candidate of pendingCandidates) {
          try {
            await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (error) {
            console.error('Error adding pending ICE candidate:', error);
          }
        }
        pendingIceCandidates.current.delete(streamId);
      }

      // Create answer (recv-only is handled by not adding any local tracks)
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);

      if (wsRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'answer',
          sdp: answer.sdp,
          streamId: streamId,
          broadcasterId: message.broadcasterId,
          coHostId: message.coHostId,
        }));
      }
    } catch (error) {
      console.error('Handle offer error:', error);
    }
  };

  const handleIceCandidate = async (message: any) => {
    try {
      const streamId = message.broadcasterId || message.coHostId || message.streamId;
      const stream = streams.find(s => s.id === streamId);
      
      if (stream && stream.peerConnection.remoteDescription) {
        // Remote description is set, we can add the ICE candidate
        await stream.peerConnection.addIceCandidate(
          new RTCIceCandidate(message.candidate)
        );
      } else {
        // If the stream doesn't exist yet or remote description isn't set, store it for later
        const pendingCandidates = pendingIceCandidates.current.get(streamId) || [];
        pendingIceCandidates.current.set(streamId, [...pendingCandidates, message.candidate]);
        console.log('Storing pending ICE candidate for stream:', streamId, pendingCandidates.length + 1);
      }
    } catch (error) {
      console.error('Handle ICE candidate error:', error);
    }
  };

  const handleStreamEnded = (streamId: string) => {
    console.log('Stream ended:', streamId);
    setStreams(prev => {
      const stream = prev.find(s => s.id === streamId);
      if (stream) {
        stream.peerConnection.close();
        onStreamEnded?.(streamId);
        return prev.filter(s => s.id !== streamId);
      }
      return prev;
    });
  };

  useEffect(() => {
    return () => {
      disconnectFromStream();
      // Clean up pending ICE candidates
      pendingIceCandidates.current.clear();
    };
  }, []);

  const renderStreams = () => {
    console.log('Rendering streams:', streams.length, streams.map(s => ({ id: s.id, isCoHost: s.isCoHost, broadcasterId: s.broadcasterId })));
    
    if (streams.length === 0) {
      return (
        <View style={styles.noStreamsContainer}>
          <Text style={styles.noStreamsText}>No streams available</Text>
          <Text style={styles.noStreamsSubtext}>Waiting for broadcasters or co-hosts to join...</Text>
        </View>
      );
    }

    if (streams.length === 1) {
      const stream = streams[0];
      let label = '';
      if (stream.isCoHost) {
        label = 'Co-Host';
      } else if (stream.broadcasterId) {
        label = 'Broadcaster';
      } else {
        label = 'Stream';
      }

      // Use a dynamic key that changes when video tracks are added
      const videoTracks = stream.stream.getVideoTracks().length;
      const key = `${stream.id}-${videoTracks}`;

      // Skip rendering until video tracks are present
      if (videoTracks === 0) {
        return (
          <View style={styles.noStreamsContainer}>
            <Text style={styles.noStreamsText}>Waiting for video...</Text>
          </View>
        );
      }

      return (
        <View key={key} style={styles.singleStreamContainer}>
          <RTCView
            streamURL={stream.stream.toURL()}
            style={styles.singleStream}
            objectFit="cover"
          />
          <View style={styles.streamLabel}>
            <Text style={styles.streamLabelText}>
              {label}
            </Text>
          </View>
        </View>
      );
    }

    // Grid layout for multiple streams
    const cols = streams.length <= 2 ? 2 : 2;
    const rows = Math.ceil(streams.length / cols);

    return (
      <ScrollView style={styles.gridScrollContainer} contentContainerStyle={styles.gridScrollContent}>
        <View style={styles.gridContainer}>
          {streams.map((stream, index) => {
            // Determine the proper label based on stream type
            let label = '';
            if (stream.isCoHost) {
              label = `Co-Host ${index + 1}`;
            } else if (stream.broadcasterId) {
              label = `Broadcaster ${index + 1}`;
            } else {
              label = `Stream ${index + 1}`;
            }

            console.log('Rendering stream:', stream.id, label);

            // Use a dynamic key that changes when video tracks are added
            const videoTracks = stream.stream.getVideoTracks().length;
            const key = `${stream.id}-${videoTracks}`;

            // Skip rendering until video tracks are present
            if (videoTracks === 0) {
              return null;
            }

            return (
              <View key={key} style={[
                styles.gridItem,
                { 
                  width: width / cols - 10,
                  height: (height * 0.4) - 10,
                }
              ]}>
                <RTCView
                  streamURL={stream.stream.toURL()}
                  style={styles.gridStream}
                  objectFit="cover"
                />
                <View style={styles.streamLabel}>
                  <Text style={styles.streamLabelText}>
                    {label}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    );
  };

  return (
    <View style={styles.container}>
      {renderStreams()}
      
      <View style={styles.controls}>
        <TouchableOpacity
          style={[styles.button, isConnected ? styles.disconnectButton : styles.connectButton]}
          onPress={isConnected ? disconnectFromStream : connectToStream}
        >
          <Text style={styles.buttonText}>
            {isConnected ? 'Disconnect' : 'Connect to Stream'}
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
          Status: {isConnected ? 'Connected' : 'Disconnected'}
        </Text>
        <Text style={styles.statusText}>
          Streams: {streams.length}
        </Text>
        <Text style={styles.statusText}>
          Broadcasters: {streams.filter(s => s.broadcasterId && !s.isCoHost).length}
        </Text>
        <Text style={styles.statusText}>
          Co-Hosts: {streams.filter(s => s.isCoHost).length}
        </Text>
        {streams.map((stream, index) => (
          <Text key={stream.id} style={styles.statusText}>
            {index + 1}: {stream.isCoHost ? 'Co-Host' : 'Broadcaster'} ({stream.id.substring(0, 8)}...)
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
  noStreamsContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  noStreamsText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  noStreamsSubtext: {
    color: '#ccc',
    fontSize: 14,
    textAlign: 'center',
  },
  singleStreamContainer: {
    flex: 1,
    position: 'relative',
  },
  singleStream: {
    flex: 1,
    width: width,
    height: height * 0.7,
  },
  gridContainer: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 5,
  },
  gridScrollContainer: {
    flex: 1,
  },
  gridScrollContent: {
    flexGrow: 1,
  },
  gridItem: {
    margin: 5,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  gridStream: {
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
  connectButton: {
    backgroundColor: '#2196F3',
  },
  disconnectButton: {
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
});

export default WebRTCViewer; 