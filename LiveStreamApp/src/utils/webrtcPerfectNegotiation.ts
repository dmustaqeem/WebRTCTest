import { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate } from 'react-native-webrtc';

export const addPerfectNegotiation = (
  pc: RTCPeerConnection,
  send: (msg: any) => void,
  polite: boolean
) => {
  let makingOffer = false;
  let ignoreOffer = false;

  (pc as any).addEventListener('negotiationneeded', async () => {
    try {
      makingOffer = true;
      await pc.setLocalDescription(await pc.createOffer());
      send({ type: 'offer', sdp: pc.localDescription!.sdp });
    } finally {
      makingOffer = false;
    }
  });

  (pc as any).addEventListener('icecandidate', ({ candidate }: any) => {
    if (candidate) send({ type: 'ice-candidate', candidate });
  });

  return async (msg: any) => {
    try {
      if (msg.type === 'ice-candidate' && msg.candidate) {
        await pc.addIceCandidate(msg.candidate).catch(() => {
          /* ignore if we have no remote description yet */
        });
        return;
      }

      if (!msg.sdp) return;           // not an SDP message

      const desc = new RTCSessionDescription(msg);
      const offerCollision =
        msg.type === 'offer' &&
        (makingOffer || pc.signalingState !== 'stable');

      ignoreOffer = !polite && offerCollision;
      if (ignoreOffer) {
        console.log('[PN] impolite – ignoring offer');
        return;
      }

      if (msg.type === 'offer') {
        await pc.setRemoteDescription(desc);
        await pc.setLocalDescription(await pc.createAnswer());
        send({ type: 'answer', sdp: pc.localDescription!.sdp });
      } else {
        await pc.setRemoteDescription(desc); // answer
      }
    } catch (e) {
      console.error('[PN] error:', e);
    }
  };
}; 