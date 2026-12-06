// MediaPipe Pose Landmarker (běží lokálně v prohlížeči, z CDN se stahuje jen knihovna a model).

const VERSION = '0.10.14';
const LIB_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

// Indexy landmarků, které používáme.
export const LM = {
  nose: 0, leftEye: 2, rightEye: 5, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftHip: 23, rightHip: 24,
};

const BONES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
];
const POINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24];

export async function createPoseLandmarker(onStatus = () => {}) {
  onStatus('Načítám MediaPipe…');
  const { FilesetResolver, PoseLandmarker } = await import(LIB_URL);
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const base = { modelAssetPath: MODEL_URL };
  const opts = {
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  try {
    onStatus('Načítám model (GPU)…');
    const lm = await PoseLandmarker.createFromOptions(fileset, { ...opts, baseOptions: { ...base, delegate: 'GPU' } });
    return { landmarker: lm, delegate: 'GPU' };
  } catch (err) {
    console.warn('GPU delegate selhal, zkouším CPU', err);
    onStatus('GPU nejde, načítám model (CPU)…');
    const lm = await PoseLandmarker.createFromOptions(fileset, { ...opts, baseOptions: { ...base, delegate: 'CPU' } });
    return { landmarker: lm, delegate: 'CPU' };
  }
}

// Smyčka: pro každý nový snímek videa zavolá onResult(result, timestampMs).
export function runPoseLoop(video, landmarker, onResult) {
  let lastVideoTime = -1;
  let stopped = false;
  function tick() {
    if (stopped) return;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const ts = performance.now();
      const result = landmarker.detectForVideo(video, ts);
      onResult(result, ts);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  return () => { stopped = true; };
}

// Vykreslí kostru. Canvas má stejný rozměr jako video, zrcadlení řeší CSS.
export function drawSkeleton(ctx, landmarks, { color = '#D9F500', minVis = 0.4 } = {}) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;
  ctx.lineWidth = Math.max(3, w / 300);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 6;
  for (const [a, b] of BONES) {
    const p = landmarks[a], q = landmarks[b];
    if ((p.visibility ?? 1) < minVis || (q.visibility ?? 1) < minVis) continue;
    ctx.beginPath();
    ctx.moveTo(p.x * w, p.y * h);
    ctx.lineTo(q.x * w, q.y * h);
    ctx.stroke();
  }
  for (const i of POINTS) {
    const p = landmarks[i];
    if ((p.visibility ?? 1) < minVis) continue;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, i === 15 || i === 16 ? ctx.lineWidth * 2.5 : ctx.lineWidth * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}
