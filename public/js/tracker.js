// الكاميرا + MediaPipe Face Landmarker
import { eyeFeatures } from './gaze.js';

const GOOGLE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export async function startTracker(video, onFrame) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
  });
  try {
    video.srcObject = stream;
    await video.play();
    const { FaceLandmarker, FilesetResolver } = await import('/vendor/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks('/vendor/wasm');
    const local = await fetch('/models/face_landmarker.task', { method: 'HEAD' }).then(r => r.ok, () => false);
    const create = delegate => FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: local ? '/models/face_landmarker.task' : GOOGLE_MODEL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    const landmarker = await create('GPU').catch(() => create('CPU'));

    let lastTime = -1, running = true;
    const loop = () => {
      if (!running) return;
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        const t = performance.now();
        const r = landmarker.detectForVideo(video, t);
        const lm = r.faceLandmarks?.[0];
        if (!lm) onFrame({ t, face: false });
        else {
          const shapes = Object.fromEntries((r.faceBlendshapes?.[0]?.categories || []).map(c => [c.categoryName, c.score]));
          const { vector, ear } = eyeFeatures(lm, shapes, r.facialTransformationMatrixes?.[0]?.data,
            video.videoWidth / video.videoHeight);
          // الكاميرا ترى الوجه معكوساً، وأسماء MediaPipe تخص عين الشخص نفسه
          onFrame({ t, face: true, vector, ear, left: shapes.eyeBlinkLeft || 0, right: shapes.eyeBlinkRight || 0 });
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return () => { running = false; stream.getTracks().forEach(t => t.stop()); landmarker.close(); };
  } catch (e) {
    stream.getTracks().forEach(t => t.stop());
    throw e;
  }
}
