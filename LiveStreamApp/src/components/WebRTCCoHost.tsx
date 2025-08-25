import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Dimensions,
  Platform,
  ScrollView,
} from 'react-native';
import {
  RTCPeerConnection,
  RTCView,
  mediaDevices,
  RTCIceCandidate,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { requestAllPermissions } from '../utils/permissions';

const { width, height } = Dimensions.get('window');

interface WebRTCCoHostProps {
  streamKey: string;
  serverUrl: string;
  onStreamStarted?: () => void;
  onStreamStopped?: () => void;
  maxCoHosts?: number;
}

interface CoHost {
  id: string;
  stream: any;
  peerConnection: RTCPeerConnection;
  isLocal: boolean;
}

const WebRTCCoHost: React.FC<WebRTCCoHostProps> = ({
  streamKey,
  serverUrl,
  onStreamStarted,
  onStreamStopped,
  maxCoHosts = 4,
}) => {
  const [isStreaming, setIsStreaming] = useState(false);
  const [localStream, setLocalStream] = useState<any>(null);
  const [coHosts, setCoHosts] = useState<CoHost[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [viewersCount, setViewersCount] = useState(0);

  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const coHostConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<any>(null);
  const coHostIdRef = useRef<string>('');
  const pendingIceCandidates = useRef<Map<string, any[]>>(new Map());

  const configuration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
    ],
  };

  const startStreaming = async () => {
    try {
      setError(null);
      console.log('=== Starting co-host streaming process ===');
      console.log('Stream key:', streamKey);
      console.log('Server URL:', serverUrl);
      console.log('Max co-hosts:', maxCoHosts);
      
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
        {
          audio: true,
          video: {
            width: { ideal: 640, min: 320 },
            height: { ideal: 480, min: 240 },
            frameRate: { ideal: 30, min: 15 },
            facingMode: 'user',
          },
        },
        {
          audio: true,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: 'user',
          },
        },
        {
          audio: true,
          video: true,
        },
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
      setLocalStream(stream);
      localStreamRef.current = stream;

      // Add local stream to co-hosts list
      const localCoHost: CoHost = {
        id: 'local',
        stream,
        peerConnection: null as any,
        isLocal: true,
      };
      setCoHosts([localCoHost]);

      // Connect to signaling server as co-host
      console.log('Connecting to signaling server as co-host...');
      const wsUrl = `${serverUrl}/cohost/${streamKey}`;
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
      }, 10000);

      ws.onopen = () => {
        console.log('Connected to signaling server as co-host');
        clearTimeout(connectionTimeout);
        setIsStreaming(true);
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
      console.log('Stopping co-host streaming...');
      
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

      // Close peer connections
      peerConnections.current.forEach((pc) => {
        pc.close();
      });
      peerConnections.current.clear();

      // Close co-host connections
      coHostConnections.current.forEach((pc) => {
        pc.close();
      });
      coHostConnections.current.clear();

      setCoHosts([]);
      setIsStreaming(false);
      onStreamStopped?.();
      
      // Clear pending ICE candidates
      pendingIceCandidates.current.clear();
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
          console.log('Broadcaster joined:', message.broadcasterId);
          // Request connection to this broadcaster
          await handleBroadcasterJoined(message.broadcasterId);
          break;
        case 'broadcaster-left':
          console.log('Broadcaster left:', message.broadcasterId);
          handleBroadcasterLeft(message.broadcasterId);
          break;
        case 'cohost-joined':
          await handleCoHostJoined(message.coHostId);
          break;
        case 'cohost-left':
          handleCoHostLeft(message.coHostId);
          break;
        case 'cohost-offer':
          await handleCoHostOffer(message);
          break;
        case 'cohost-answer':
          await handleCoHostAnswer(message);
          break;
        case 'broadcaster-answer':
          await handleBroadcasterAnswer(message);
          break;
        case 'ice-candidate':
          await handleIceCandidate(message);
          break;
        case 'request-offer':
          await handleRequestOffer(message);
          break;
        case 'viewers-count':
          setViewersCount(message.count);
          break;
        case 'cohosts-count':
          console.log('Current co-hosts count:', message.count);
          break;
        case 'broadcasters-count':
          console.log('Current broadcasters count:', message.count);
          break;
        default:
          console.log('Unknown message type:', message.type);
      }
    } catch (error) {
      console.error('Handle signaling message error:', error);
    }
  };

  const handleViewerJoined = async (viewerId: string) => {
    try {
      console.log('=== Co-Host: Viewer joined ===');
      console.log('Viewer ID:', viewerId);
      console.log('Local stream available:', !!localStreamRef.current);
      console.log('Local stream tracks:', localStreamRef.current?.getTracks().map((t: any) => t.kind));
      
      const peerConnection = new RTCPeerConnection(configuration);
      peerConnections.current.set(viewerId, peerConnection);

      // Add local stream tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track: any) => {
          console.log('Adding track to peer connection:', track.kind);
          peerConnection.addTrack(track, localStreamRef.current);
        });
      } else {
        console.error('No local stream available for viewer!');
      }

      // Handle ICE candidates
      (peerConnection as any).addEventListener('icecandidate', (event: any) => {
        if (event.candidate && wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'ice-candidate',
            candidate: event.candidate,
            // Remove viewerId since we're sending to all viewers
          }));
        }
      });

      // Create offer
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);

      console.log('Created offer for viewer:', viewerId);
      console.log('Offer SDP length:', offer.sdp.length);

      if (wsRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'offer',
          sdp: offer.sdp,
          // Remove viewerId since we're sending to all viewers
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
      peerConnection.close();
      peerConnections.current.delete(viewerId);
    }
  };

  const handleBroadcasterJoined = async (broadcasterId: string) => {
    try {
      console.log('Broadcaster joined:', broadcasterId);
      const peerConnection = new RTCPeerConnection(configuration);
      peerConnections.current.set(broadcasterId, peerConnection);

      // Add local stream tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track: any) => {
          console.log('Adding track to broadcaster connection:', track.kind);
          peerConnection.addTrack(track, localStreamRef.current);
        });
      }

      // Handle ICE candidates
      (peerConnection as any).addEventListener('icecandidate', (event: any) => {
        if (event.candidate && wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'ice-candidate',
            candidate: event.candidate,
            broadcasterId,
          }));
        }
      });

      // Create offer for broadcaster
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);

      if (wsRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'broadcaster-offer',
          sdp: offer.sdp,
          broadcasterId,
        }));
      }
    } catch (error) {
      console.error('Handle broadcaster joined error:', error);
    }
  };

  const handleBroadcasterLeft = (broadcasterId: string) => {
    console.log('Broadcaster left:', broadcasterId);
    const peerConnection = peerConnections.current.get(broadcasterId);
    if (peerConnection) {
      peerConnection.close();
      peerConnections.current.delete(broadcasterId);
    }
  };

  const handleCoHostJoined = async (coHostId: string) => {
    try {
      console.log('Co-host joined:', coHostId);
      
      // Check if we've reached the maximum number of co-hosts
      if (coHosts.length >= maxCoHosts) {
        console.log('Maximum co-hosts reached, ignoring new co-host');
        return;
      }

      const peerConnection = new RTCPeerConnection(configuration);
      coHostConnections.current.set(coHostId, peerConnection);

      // Add local stream tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track: any) => {
          console.log('Adding track to co-host connection:', track.kind);
          peerConnection.addTrack(track, localStreamRef.current);
        });
      }

      // Handle incoming tracks from co-host
      (peerConnection as any).addEventListener('track', (event: any) => {
        console.log('Received track from co-host:', event.track);
        const stream = event.streams[0];
        
        if (stream) {
          const newCoHost: CoHost = {
            id: coHostId,
            stream,
            peerConnection,
            isLocal: false,
          };
          
          setCoHosts(prev => [...prev, newCoHost]);
        }
      });

      // Handle ICE candidates
      (peerConnection as any).addEventListener('icecandidate', (event: any) => {
        if (event.candidate && wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'ice-candidate',
            candidate: event.candidate,
            coHostId,
          }));
        }
      });

      // Create offer for co-host
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);

      if (wsRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'cohost-offer',
          sdp: offer.sdp,
          coHostId,
        }));
      }
    } catch (error) {
      console.error('Handle co-host joined error:', error);
    }
  };

  const handleCoHostLeft = (coHostId: string) => {
    console.log('Co-host left:', coHostId);
    const peerConnection = coHostConnections.current.get(coHostId);
    if (peerConnection) {
      peerConnection.close();
      coHostConnections.current.delete(coHostId);
    }
    
    // Remove co-host from state
    setCoHosts(prev => prev.filter(coHost => coHost.id !== coHostId));
  };

  const handleCoHostOffer = async (message: any) => {
    try {
      console.log('Received co-host offer:', message.coHostId);
      const peerConnection = new RTCPeerConnection(configuration);
      coHostConnections.current.set(message.coHostId, peerConnection);

      // Add local stream tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track: any) => {
          peerConnection.addTrack(track, localStreamRef.current);
        });
      }

      // Handle incoming tracks from co-host
      (peerConnection as any).addEventListener('track', (event: any) => {
        console.log('Received track from co-host offer:', event.track);
        const stream = event.streams[0];
        
        if (stream) {
          const newCoHost: CoHost = {
            id: message.coHostId,
            stream,
            peerConnection,
            isLocal: false,
          };
          
          setCoHosts(prev => [...prev, newCoHost]);
        }
      });

      // Handle ICE candidates
      (peerConnection as any).addEventListener('icecandidate', (event: any) => {
        if (event.candidate && wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'ice-candidate',
            candidate: event.candidate,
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

      // Process any pending ICE candidates for this co-host
      const pendingCandidates = pendingIceCandidates.current.get(message.coHostId);
      if (pendingCandidates) {
        console.log('Processing pending ICE candidates for co-host:', message.coHostId, pendingCandidates.length);
        for (const candidate of pendingCandidates) {
          try {
            await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (error) {
            console.error('Error adding pending ICE candidate:', error);
          }
        }
        pendingIceCandidates.current.delete(message.coHostId);
      }

      // Create answer
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);

      if (wsRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'cohost-answer',
          sdp: answer.sdp,
          coHostId: message.coHostId,
        }));
      }
    } catch (error) {
      console.error('Handle co-host offer error:', error);
    }
  };

  const handleCoHostAnswer = async (message: any) => {
    try {
      const peerConnection = coHostConnections.current.get(message.coHostId);
      if (peerConnection) {
        await peerConnection.setRemoteDescription(
          new RTCSessionDescription({
            type: 'answer',
            sdp: message.sdp,
          })
        );
      }
    } catch (error) {
      console.error('Handle co-host answer error:', error);
    }
  };

  const handleBroadcasterAnswer = async (message: any) => {
    try {
      const peerConnection = peerConnections.current.get(message.broadcasterId);
      if (peerConnection) {
        await peerConnection.setRemoteDescription(
          new RTCSessionDescription({
            type: 'answer',
            sdp: message.sdp,
          })
        );
      }
    } catch (error) {
      console.error('Handle broadcaster answer error:', error);
    }
  };

  const handleIceCandidate = async (message: any) => {
    try {
      let peerConnection;
      let streamId = '';
      
      if (message.viewerId) {
        peerConnection = peerConnections.current.get(message.viewerId);
        streamId = message.viewerId;
      } else if (message.broadcasterId) {
        peerConnection = peerConnections.current.get(message.broadcasterId);
        streamId = message.broadcasterId;
      } else if (message.coHostId) {
        peerConnection = coHostConnections.current.get(message.coHostId);
        streamId = message.coHostId;
      }
      
      if (peerConnection && peerConnection.remoteDescription) {
        // Remote description is set, we can add the ICE candidate
        await peerConnection.addIceCandidate(
          new RTCIceCandidate(message.candidate)
        );
      } else {
        // If the peer connection doesn't exist yet or remote description isn't set, store it for later
        const pendingCandidates = pendingIceCandidates.current.get(streamId) || [];
        pendingIceCandidates.current.set(streamId, [...pendingCandidates, message.candidate]);
        console.log('Storing pending ICE candidate for stream:', streamId, pendingCandidates.length + 1);
      }
    } catch (error) {
      console.error('Handle ICE candidate error:', error);
    }
  };

  const handleRequestOffer = async (message: any) => {
    try {
      console.log('Received request-offer from viewer:', message.viewerId);
      
      // Check if we already have a peer connection for this viewer
      let peerConnection = peerConnections.current.get(message.viewerId);
      if (!peerConnection) {
        // Create new peer connection for this viewer
        peerConnection = new RTCPeerConnection(configuration);
        peerConnections.current.set(message.viewerId, peerConnection);

        // Add local stream tracks
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track: any) => {
            console.log('Adding track to peer connection:', track.kind);
            peerConnection!.addTrack(track, localStreamRef.current);
          });
        }

        // Handle ICE candidates
        (peerConnection as any).addEventListener('icecandidate', (event: any) => {
          if (event.candidate && wsRef.current) {
            wsRef.current.send(JSON.stringify({
              type: 'ice-candidate',
              candidate: event.candidate,
              viewerId: message.viewerId,
            }));
          }
        });
      }

      // Create offer
      if (peerConnection) {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);

        if (wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'offer',
            sdp: offer.sdp,
            // Remove viewerId since we're sending to all viewers
          }));
        }
      }
    } catch (error) {
      console.error('Handle request-offer error:', error);
    }
  };

  useEffect(() => {
    return () => {
      stopStreaming();
      // Clean up pending ICE candidates
      pendingIceCandidates.current.clear();
    };
  }, []);

  const renderCoHostGrid = () => {
    const gridCoHosts = coHosts.slice(0, maxCoHosts);
    const cols = maxCoHosts <= 2 ? 2 : 2;
    const rows = Math.ceil(gridCoHosts.length / cols);

    return (
      <View style={styles.gridContainer}>
        {gridCoHosts.map((coHost, index) => {
          // Use a dynamic key that changes when video tracks are added
          const videoTracks = coHost.stream.getVideoTracks().length;
          const key = `${coHost.id}-${videoTracks}`;
          
          // Skip rendering until video tracks are present
          if (videoTracks === 0) {
            return null;
          }
          
          return (
            <View key={key} style={[
              styles.gridItem,
              { 
                width: width / cols - 10,
                height: (height * 0.6) / rows - 10,
              }
            ]}>
              <RTCView
                streamURL={coHost.stream.toURL()}
                style={styles.videoStream}
                objectFit="cover"
              />
              <View style={styles.coHostLabel}>
                <Text style={styles.coHostLabelText}>
                  {coHost.isLocal ? 'You' : `Co-Host ${index}`}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {coHosts.length > 0 && renderCoHostGrid()}
      
      <View style={styles.controls}>
        <TouchableOpacity
          style={[styles.button, isStreaming ? styles.stopButton : styles.startButton]}
          onPress={isStreaming ? stopStreaming : startStreaming}
        >
          <Text style={styles.buttonText}>
            {isStreaming ? 'Stop Co-Hosting' : 'Start Co-Hosting'}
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
          Status: {isStreaming ? 'Co-Hosting' : 'Not Co-Hosting'}
        </Text>
        <Text style={styles.statusText}>
          Co-Hosts: {coHosts.length}/{maxCoHosts}
        </Text>
        <Text style={styles.statusText}>
          Viewers: {viewersCount}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  gridContainer: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 5,
  },
  gridItem: {
    margin: 5,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  videoStream: {
    flex: 1,
    borderRadius: 10,
  },
  coHostLabel: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  coHostLabelText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  controls: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  button: {
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 25,
    minWidth: 200,
    alignItems: 'center',
  },
  startButton: {
    backgroundColor: '#4CAF50',
  },
  stopButton: {
    backgroundColor: '#f44336',
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  errorContainer: {
    position: 'absolute',
    top: 100,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(244, 67, 54, 0.9)',
    padding: 15,
    borderRadius: 10,
  },
  errorText: {
    color: '#fff',
    fontSize: 14,
    textAlign: 'center',
  },
  statusContainer: {
    position: 'absolute',
    top: 50,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    padding: 10,
    borderRadius: 10,
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    marginBottom: 2,
  },
});

export default WebRTCCoHost; 