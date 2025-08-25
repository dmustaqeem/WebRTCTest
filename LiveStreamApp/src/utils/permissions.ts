import { request, PERMISSIONS, RESULTS, check } from 'react-native-permissions';
import { Platform, Alert } from 'react-native';

export const requestCameraPermission = async (): Promise<boolean> => {
  try {
    const permission = Platform.OS === 'ios' 
      ? PERMISSIONS.IOS.CAMERA 
      : PERMISSIONS.ANDROID.CAMERA;
    
    // First check if permission is already granted
    const checkResult = await check(permission);
    if (checkResult === RESULTS.GRANTED) {
      return true;
    }
    
    // Request permission if not granted
    const result = await request(permission);
    console.log('Camera permission result:', result);
    return result === RESULTS.GRANTED;
  } catch (error) {
    console.error('Camera permission error:', error);
    return false;
  }
};

export const requestMicrophonePermission = async (): Promise<boolean> => {
  try {
    const permission = Platform.OS === 'ios' 
      ? PERMISSIONS.IOS.MICROPHONE 
      : PERMISSIONS.ANDROID.RECORD_AUDIO;
    
    // First check if permission is already granted
    const checkResult = await check(permission);
    if (checkResult === RESULTS.GRANTED) {
      return true;
    }
    
    // Request permission if not granted
    const result = await request(permission);
    console.log('Microphone permission result:', result);
    return result === RESULTS.GRANTED;
  } catch (error) {
    console.error('Microphone permission error:', error);
    return false;
  }
};

export const requestAllPermissions = async (): Promise<boolean> => {
  try {
    console.log('Requesting camera and microphone permissions...');
    
    const cameraPermission = await requestCameraPermission();
    console.log('Camera permission granted:', cameraPermission);
    
    const microphonePermission = await requestMicrophonePermission();
    console.log('Microphone permission granted:', microphonePermission);
    
    const allGranted = cameraPermission && microphonePermission;
    
    if (!allGranted) {
      Alert.alert(
        'Permissions Required',
        'Camera and microphone permissions are required for live streaming. Please grant these permissions in your device settings.',
        [
          { text: 'OK', onPress: () => console.log('Permission alert dismissed') }
        ]
      );
    }
    
    return allGranted;
  } catch (error) {
    console.error('Error requesting permissions:', error);
    return false;
  }
}; 