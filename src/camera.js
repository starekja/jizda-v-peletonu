// Spuštění webkamery. Video zůstává v prohlížeči.

export async function startCamera(video, { width = 1280, height = 720 } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Prohlížeč nepodporuje kameru. Otevři stránku přes localhost nebo HTTPS v Chrome či Edge.');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: width }, height: { ideal: height }, facingMode: 'user' },
    });
  } catch (err) {
    if (err.name === 'NotAllowedError') throw new Error('Kamera nemá oprávnění. Povol ji v liště prohlížeče (ikona kamery) a načti stránku znovu.');
    if (err.name === 'NotFoundError') throw new Error('Nenašel jsem žádnou kameru.');
    if (err.name === 'NotReadableError') throw new Error('Kameru používá jiná aplikace. Zavři ji a načti stránku znovu.');
    throw new Error('Kamera nejde spustit: ' + err.message);
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await new Promise((res) => {
    if (video.readyState >= 2) res();
    else video.addEventListener('loadeddata', res, { once: true });
  });
  await video.play();
  return stream;
}
