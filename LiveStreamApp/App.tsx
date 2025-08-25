/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import React, { useState } from 'react';
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Alert,
  StatusBar,
  Modal,
  TextInput,
  Platform,
} from 'react-native';
import WebRTCBroadcaster from './src/components/WebRTCBroadcaster';
import WebRTCViewer from './src/components/WebRTCViewer';
import WebRTCCoHost from './src/components/WebRTCCoHost';
import { requestAllPermissions } from './src/utils/permissions';

type AppMode = 'home' | 'broadcaster' | 'viewer' | 'permissions' | 'cohost';

const App = () => {
  const [currentMode, setCurrentMode] = useState<AppMode>('home');
  const [streamKey, setStreamKey] = useState('test-stream-123');
  const [serverUrl, setServerUrl] = useState('ws://10.131.49.22:8080'); // Your computer's IP address
  const [showModal, setShowModal] = useState(false);
  const [modalType, setModalType] = useState<'broadcast' | 'view' | 'cohost'>('broadcast');
  const [inputText, setInputText] = useState('');

  const handleStartBroadcasting = () => {
    console.log('handleStartBroadcasting called');
    if (Platform.OS === 'ios') {
      Alert.prompt(
        'Enter Stream Key',
        'Enter a unique stream key for your broadcast:',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Start',
            onPress: (text) => {
              if (text && text.trim()) {
                setStreamKey(text.trim());
                setCurrentMode('broadcaster');
              }
            },
          },
        ],
        'plain-text',
        streamKey
      );
    } else {
      console.log('Setting modal for broadcast on Android');
      setInputText(streamKey);
      setModalType('broadcast');
      setShowModal(true);
    }
  };

  const handleStartCoHosting = () => {
    console.log('handleStartCoHosting called');
    if (Platform.OS === 'ios') {
      Alert.prompt(
        'Enter Stream Key',
        'Enter the stream key to join as co-host:',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Join',
            onPress: (text) => {
              if (text && text.trim()) {
                setStreamKey(text.trim());
                setCurrentMode('cohost');
              }
            },
          },
        ],
        'plain-text',
        streamKey
      );
    } else {
      console.log('Setting modal for cohost on Android');
      setInputText(streamKey);
      setModalType('cohost');
      setShowModal(true);
    }
  };

  const handleStartViewing = () => {
    console.log('handleStartViewing called');
    if (Platform.OS === 'ios') {
      Alert.prompt(
        'Enter Stream Key',
        'Enter the stream key to view:',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Watch',
            onPress: (text) => {
              if (text && text.trim()) {
                setStreamKey(text.trim());
                setCurrentMode('viewer');
              }
            },
          },
        ],
        'plain-text',
        streamKey
      );
    } else {
      console.log('Setting modal for view on Android');
      setInputText(streamKey);
      setModalType('view');
      setShowModal(true);
    }
  };

  const handleModalSubmit = () => {
    console.log('handleModalSubmit called with inputText:', inputText);
    if (inputText && inputText.trim()) {
      setStreamKey(inputText.trim());
      if (modalType === 'broadcast') {
        console.log('Setting mode to broadcaster');
        setCurrentMode('broadcaster');
      } else if (modalType === 'cohost') {
        console.log('Setting mode to cohost');
        setCurrentMode('cohost');
      } else {
        console.log('Setting mode to viewer');
        setCurrentMode('viewer');
      }
    }
    setShowModal(false);
    setInputText('');
  };

  const handleModalCancel = () => {
    console.log('handleModalCancel called');
    setShowModal(false);
    setInputText('');
  };

  const handleTestPermissions = async () => {
    const hasPermissions = await requestAllPermissions();
    Alert.alert(
      'Permissions Test',
      hasPermissions 
        ? 'Camera and microphone permissions granted! ✅' 
        : 'Camera and microphone permissions denied! ❌'
    );
  };

  const renderModal = () => (
    <Modal
      visible={showModal}
      transparent={true}
      animationType="slide"
      onRequestClose={handleModalCancel}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <Text style={styles.modalTitle}>
            {modalType === 'broadcast' 
              ? 'Enter Stream Key' 
              : modalType === 'cohost'
              ? 'Enter Stream Key to Co-Host'
              : 'Enter Stream Key to View'}
          </Text>
          <Text style={styles.modalSubtitle}>
            {modalType === 'broadcast' 
              ? 'Enter a unique stream key for your broadcast:' 
              : modalType === 'cohost'
              ? 'Enter the stream key to join as co-host:'
              : 'Enter the stream key to view:'}
          </Text>
          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Enter stream key..."
            placeholderTextColor="#888"
            autoFocus={true}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.modalButtons}>
            <TouchableOpacity
              style={[styles.modalButton, styles.cancelButton]}
              onPress={handleModalCancel}
            >
              <Text style={styles.modalButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalButton, styles.confirmButton]}
              onPress={handleModalSubmit}
            >
              <Text style={styles.modalButtonText}>
                {modalType === 'broadcast' ? 'Start' : modalType === 'cohost' ? 'Join' : 'Watch'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderHomeScreen = () => (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1a1a1a" />
      <View style={styles.header}>
        <Text style={styles.title}>LiveStream App</Text>
        <Text style={styles.subtitle}>WebRTC Live Streaming with Co-Hosting</Text>
      </View>

      <View style={styles.content}>
        <TouchableOpacity
          style={[styles.button, styles.broadcastButton]}
          onPress={handleStartBroadcasting}
          activeOpacity={0.7}
        >
          <Text style={styles.buttonText}>Start Broadcasting</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.cohostButton]}
          onPress={handleStartCoHosting}
          activeOpacity={0.7}
        >
          <Text style={styles.buttonText}>Join as Co-Host</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.viewButton]}
          onPress={handleStartViewing}
          activeOpacity={0.7}
        >
          <Text style={styles.buttonText}>Watch Stream</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.permissionButton]}
          onPress={handleTestPermissions}
          activeOpacity={0.7}
        >
          <Text style={styles.buttonText}>Test Permissions</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          Server: {serverUrl}
        </Text>
        <Text style={styles.footerText}>
          Stream Key: {streamKey}
        </Text>
        <Text style={styles.footerText}>
          Co-Hosting: Up to 4 users per stream
        </Text>
      </View>
    </SafeAreaView>
  );

  const renderBroadcaster = () => (
    <View style={styles.fullScreen}>
      <WebRTCBroadcaster
        streamKey={streamKey}
        serverUrl={serverUrl}
        onStreamStarted={() => console.log('Stream started')}
        onStreamStopped={() => console.log('Stream stopped')}
      />
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => setCurrentMode('home')}
        activeOpacity={0.7}
      >
        <Text style={styles.backButtonText}>← Back</Text>
      </TouchableOpacity>
    </View>
  );

  const renderCoHost = () => (
    <View style={styles.fullScreen}>
      <WebRTCCoHost
        streamKey={streamKey}
        serverUrl={serverUrl}
        onStreamStarted={() => console.log('Co-host stream started')}
        onStreamStopped={() => console.log('Co-host stream stopped')}
        maxCoHosts={4}
      />
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => setCurrentMode('home')}
        activeOpacity={0.7}
      >
        <Text style={styles.backButtonText}>← Back</Text>
      </TouchableOpacity>
    </View>
  );

  const renderViewer = () => (
    <View style={styles.fullScreen}>
      <WebRTCViewer
        streamKey={streamKey}
        serverUrl={serverUrl}
        onStreamReceived={(streamId) => console.log('Stream received:', streamId)}
        onStreamEnded={(streamId) => console.log('Stream ended:', streamId)}
      />
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => setCurrentMode('home')}
        activeOpacity={0.7}
      >
        <Text style={styles.backButtonText}>← Back</Text>
      </TouchableOpacity>
    </View>
  );

  const renderPermissions = () => (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1a1a1a" />
      <View style={styles.header}>
        <Text style={styles.title}>Permissions Test</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.permissionText}>
          This screen tests camera and microphone permissions.
        </Text>
        
        <TouchableOpacity
          style={[styles.button, styles.permissionButton]}
          onPress={handleTestPermissions}
          activeOpacity={0.7}
        >
          <Text style={styles.buttonText}>Test Permissions</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.backButton}
        onPress={() => setCurrentMode('home')}
        activeOpacity={0.7}
      >
        <Text style={styles.backButtonText}>← Back</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );

  return (
    <>
      {renderModal()}
      {(() => {
        switch (currentMode) {
          case 'broadcaster':
            return renderBroadcaster();
          case 'cohost':
            return renderCoHost();
          case 'viewer':
            return renderViewer();
          case 'permissions':
            return renderPermissions();
          default:
            return renderHomeScreen();
        }
      })()}
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a1a',
  },
  fullScreen: {
    flex: 1,
    backgroundColor: '#000',
  },
  header: {
    alignItems: 'center',
    paddingTop: 50,
    paddingBottom: 30,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 16,
    color: '#ccc',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  button: {
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 25,
    marginVertical: 10,
    alignItems: 'center',
    minHeight: 50,
    justifyContent: 'center',
  },
  broadcastButton: {
    backgroundColor: '#4CAF50',
  },
  cohostButton: {
    backgroundColor: '#9C27B0',
  },
  viewButton: {
    backgroundColor: '#2196F3',
  },
  permissionButton: {
    backgroundColor: '#FF9800',
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  footer: {
    padding: 20,
    alignItems: 'center',
  },
  footerText: {
    color: '#888',
    fontSize: 12,
    marginBottom: 5,
  },
  backButton: {
    position: 'absolute',
    top: 50,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  permissionText: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 24,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    borderRadius: 15,
    padding: 20,
    margin: 20,
    minWidth: 300,
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 10,
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#ccc',
    textAlign: 'center',
    marginBottom: 20,
  },
  textInput: {
    backgroundColor: '#333',
    borderRadius: 8,
    padding: 15,
    color: '#fff',
    fontSize: 16,
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    marginHorizontal: 5,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: '#666',
  },
  confirmButton: {
    backgroundColor: '#4CAF50',
  },
  modalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default App;
