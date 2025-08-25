# LiveStream App - WebRTC Live Streaming

A React Native app for live streaming using WebRTC technology. This app supports both broadcasting and viewing live streams with real-time video and audio.

## 🚀 Features

- **Live Broadcasting**: Start streaming with camera and microphone
- **Live Viewing**: Watch streams from other broadcasters
- **Real-time Communication**: WebRTC peer-to-peer connections
- **Cross-platform**: Works on both iOS and Android
- **Permission Management**: Camera and microphone access handling
- **Modern UI**: Clean and intuitive interface

## 📱 Supported Platforms

- iOS 12.0+
- Android API 21+

## 🛠️ Prerequisites

- Node.js 18.0+
- React Native CLI
- Xcode (for iOS development)
- Android Studio (for Android development)
- CocoaPods (for iOS dependencies)

## 📦 Installation

### 1. Clone and Install Dependencies

```bash
# Navigate to the project directory
cd LiveStreamApp

# Install React Native dependencies
npm install

# Install server dependencies
cd server
npm install
cd ..
```

### 2. iOS Setup

```bash
# Install iOS dependencies (CocoaPods)
cd ios
NO_FLIPPER=1 pod install
cd ..
```

### 3. Android Setup

The Android setup should work automatically with the current configuration.

## 🚀 Running the App

### 1. Start the Signaling Server

```bash
# Navigate to server directory
cd server

# Start the signaling server
npm start
```

The server will run on `ws://localhost:8080` by default.

### 2. Start the React Native App

#### For iOS:
```bash
# In a new terminal, from the project root
npx react-native run-ios
```

#### For Android:
```bash
# In a new terminal, from the project root
npx react-native run-android
```

## 🎯 Usage

### Broadcasting a Stream

1. Open the app
2. Tap "Start Broadcasting"
3. Enter a unique stream key (e.g., "my-stream-123")
4. Grant camera and microphone permissions
5. Tap "Start Streaming" to begin broadcasting

### Watching a Stream

1. Open the app
2. Tap "Watch Stream"
3. Enter the stream key of the broadcaster
4. Tap "Connect to Stream" to start watching

### Testing Permissions

1. Open the app
2. Tap "Test Permissions"
3. Grant camera and microphone permissions when prompted

## 🔧 Configuration

### Server URL

The default server URL is `ws://localhost:8080`. To change this:

1. Edit `App.tsx`
2. Update the `serverUrl` state variable
3. Rebuild the app

### Stream Keys

Stream keys are used to identify specific streams. They should be:
- Unique for each broadcast
- Shared between broadcaster and viewers
- Alphanumeric characters only

## 🏗️ Architecture

### Components

- **App.tsx**: Main app with navigation between modes
- **WebRTCBroadcaster.tsx**: Handles live streaming
- **WebRTCViewer.tsx**: Displays incoming streams
- **permissions.ts**: Camera/microphone permission handling

### Server

- **signaling-server.js**: WebSocket server for WebRTC signaling
- Handles broadcaster/viewer connections
- Manages SDP and ICE candidate exchange

### WebRTC Flow

1. **Broadcaster**:
   - Gets user media (camera/microphone)
   - Connects to signaling server
   - Creates peer connections for each viewer
   - Sends SDP offers and ICE candidates

2. **Viewer**:
   - Connects to signaling server
   - Receives SDP offers from broadcasters
   - Creates peer connections
   - Sends SDP answers and ICE candidates

3. **Signaling Server**:
   - Manages WebSocket connections
   - Routes messages between broadcasters and viewers
   - Handles connection state

## 🔒 Permissions

The app requires the following permissions:

### iOS
- Camera access
- Microphone access

### Android
- Camera permission
- Record audio permission

## 🐛 Troubleshooting

### Common Issues

1. **FlipperKit Errors (iOS)**
   - Solution: Use `NO_FLIPPER=1` when running pod install
   - This is already configured in the setup

2. **Permission Denied**
   - Go to device settings
   - Enable camera and microphone permissions
   - Restart the app

3. **WebSocket Connection Failed**
   - Ensure the signaling server is running
   - Check the server URL in the app
   - Verify network connectivity

4. **No Video/Audio**
   - Check device permissions
   - Ensure camera/microphone are not in use by other apps
   - Restart the app

5. **Android Broadcast Not Starting**
   - The app now includes multiple fallback strategies for Android
   - Check console logs for detailed error information
   - Ensure WebRTC is properly initialized
   - Try different constraint configurations automatically
   - Make sure the device supports the required hardware features

### Android-Specific Issues

1. **Camera/Microphone Access**
   - The app now tries multiple constraint configurations
   - Falls back to simpler constraints if advanced ones fail
   - Provides detailed logging for debugging
   - Checks WebRTC availability before attempting to access media

2. **WebRTC Initialization**
   - Ensure WebRTC is properly initialized in MainApplication.kt
   - Check that all required permissions are granted
   - Verify that the device supports the required hardware features

3. **Network Connectivity**
   - Ensure the device can reach the signaling server
   - Check firewall settings
   - Verify the server URL is correct and accessible

### Debug Mode

To enable debug logging:

```javascript
// In the components, console.log statements will show in Metro logs
console.log('WebRTC Debug:', someVariable);
```

The app now includes comprehensive logging for Android debugging:
- Platform and version information
- Permission request results
- Media constraint attempts
- Stream track information
- WebSocket connection status

## 📋 Dependencies

### React Native Dependencies
- `react-native-webrtc`: ^124.0.6
- `react-native-permissions`: ^5.4.2
- `react-native-vector-icons`: ^10.3.0

### Server Dependencies
- `ws`: ^8.14.2
- `nodemon`: ^3.0.2 (dev)

## 🔄 Development

### Adding New Features

1. **New WebRTC Features**:
   - Edit the respective component files
   - Update the signaling server if needed
   - Test on both platforms

2. **UI Changes**:
   - Modify the styles in component files
   - Test on different screen sizes

3. **Server Enhancements**:
   - Add new message types in signaling-server.js
   - Update client components accordingly

### Testing

1. **Local Testing**:
   - Use two devices/simulators
   - One as broadcaster, one as viewer
   - Test on same network first

2. **Network Testing**:
   - Test across different networks
   - Verify STUN server connectivity

## 📄 License

This project is for educational and development purposes.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📞 Support

For issues and questions:
1. Check the troubleshooting section
2. Review the console logs
3. Test permissions and network connectivity
4. Create an issue with detailed information

---

**Note**: This app uses WebRTC for peer-to-peer communication. For production use, consider implementing TURN servers for NAT traversal and additional security measures.
