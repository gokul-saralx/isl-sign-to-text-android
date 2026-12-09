import { builtIn } from './built-in.mjs';
import { createHold, describeHands, matchPersonalSign, matchSign } from './recognition.mjs';

const byId = id => document.getElementById(id);
const androidApp = Boolean(window.SignToTextAndroid) ||
  new URLSearchParams(location.search).get('platform') === 'android';
const video = byId('video');
const flipCamera = byId('flip-camera');
const photo = byId('photo');
const placeholder = byId('placeholder');
const camera = byId('camera');
const cameraState = byId('camera-state');
const upload = byId('upload');
const file = byId('file');
const output = byId('output');
const status = byId('status');
const copyStatus = byId('copy-status');

let model;
let stream;
let frame = 0;
let photoUrl;
let lastFrame = -Infinity;
const inferenceCanvas = document.createElement('canvas');
const inferenceContext = inferenceCanvas.getContext('2d', { alpha: false });

function cameraInput() {
  const width = video.videoWidth;
  const height = video.videoHeight;
  const scale = 640 / Math.max(width, height);
  if (!androidApp || !inferenceContext || scale >= 1) return video;
  const scaledWidth = Math.max(1, Math.round(width * scale));
  const scaledHeight = Math.max(1, Math.round(height * scale));
  if (inferenceCanvas.width !== scaledWidth || inferenceCanvas.height !== scaledHeight) {
    inferenceCanvas.width = scaledWidth;
    inferenceCanvas.height = scaledHeight;
  }
  inferenceContext.drawImage(video, 0, 0, scaledWidth, scaledHeight);
  return inferenceCanvas;
}
let busy = false;
let cameraStarting = false;
let cameraVersion = 0;
let facingMode = androidApp ? 'environment' : 'user';
flipCamera.hidden = !androidApp;

const say = message => { if (status.textContent !== message) status.textContent = message; };
const speakSigns = byId('speak-signs');
const speechBridge = window.SignToTextAndroid;
function stopSpeech() {
  if (speechBridge?.stopSpeech) speechBridge.stopSpeech();
  else window.speechSynthesis?.cancel();
}
speakSigns.addEventListener('change', () => {
  if (!speakSigns.checked) stopSpeech();
});

function append(sign) {
  if (sign.length > 1 && output.value && !/\s$/.test(output.value)) output.value += ' ';
  output.value += sign.length > 1 ? sign + ' ' : sign;
  output.scrollTop = output.scrollHeight;
  copyStatus.textContent = 'Added ' + sign + '.';
  if (speakSigns.checked) {
    if (speechBridge?.speakSign) speechBridge.speakSign(sign);
    else if (window.speechSynthesis) {
      const utterance = new SpeechSynthesisUtterance(sign);
      utterance.lang = 'en';
      window.speechSynthesis.speak(utterance);
    }
  }
}

function stopCamera() {
  cameraVersion++;
  cameraStarting = false;
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  resetInput();
  video.srcObject = null;
  video.hidden = true;
  placeholder.hidden = !photo.hidden;
  camera.textContent = 'Start camera';
  cameraState.textContent = photo.hidden ? 'Off' : 'Photo';
}

function clearPhoto() {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = undefined;
  photo.removeAttribute('src');
  photo.hidden = true;
}

function setBusy(active) {
  busy = active;
  camera.disabled = flipCamera.disabled = upload.disabled = active;
  updateCapture();
}

function loadModel() {
  if (!model) {
    model = (async () => {
      const { HandLandmarker, FilesetResolver } = await import('./vendor/vision_bundle.mjs');
      const vision = await FilesetResolver.forVisionTasks('./vendor/wasm');
      return HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: './vendor/hand_landmarker.task' },
        numHands: 2,
        runningMode: 'IMAGE'
      });
    })().catch(error => {
      model = undefined;
      throw error;
    });
  }
  return model;
}

camera.addEventListener('click', async () => {
  if (busy) return;
  if (stream) {
    stopCamera();
    say('Camera stopped.');
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    say('Camera access requires localhost or a secure browser page. You can still try a photo.');
    return;
  }
  setBusy(true);
  cameraStarting = true;
  const version = ++cameraVersion;
  clearPhoto();
  placeholder.hidden = false;
  cameraState.textContent = 'Opening';
  say(androidApp ? 'Allow camera access if Android asks.' : 'Allow camera access when your browser asks.');
  const startingModel = loadModel().then(
    recognizer => ({ recognizer }),
    error => ({ error })
  );
  try {
    const input = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: { ideal: facingMode }
      },
      audio: false
    });
    if (version !== cameraVersion) {
      input.getTracks().forEach(track => track.stop());
      return;
    }
    stream = input;
    const track = input.getVideoTracks()[0];
    const isFront = (track.getSettings().facingMode || facingMode) === 'user';
    video.classList.toggle('mirrored', isFront);
    video.setAttribute('aria-label', isFront ? 'Mirrored front camera preview' : 'Rear camera preview');
    video.srcObject = input;
    await video.play();
    if (version !== cameraVersion) return;
    video.hidden = false;
    placeholder.hidden = true;
    say('Starting recognition…');
    const { recognizer, error } = await startingModel;
    if (version !== cameraVersion) return;
    if (error) throw error;

    let videoTime = -1;
    lastFrame = -Infinity;
    camera.textContent = 'Stop camera';
    cameraState.textContent = 'On';
    track.addEventListener('ended', () => {
      if (version !== cameraVersion) return;
      stopCamera();
      setBusy(false);
      say('The browser ended camera access.');
    });
    const tick = now => {
      if (video.readyState >= 2 && video.currentTime !== videoTime && now - lastFrame >= 85) {
        videoTime = video.currentTime;
        lastFrame = now;
        try {
          const input = cameraInput();
          const width = input === video ? video.videoWidth : inferenceCanvas.width;
          const height = input === video ? video.videoHeight : inferenceCanvas.height;
          observe(recognizer.detect(input), width, height, now);
        } catch (error) {
          console.error(error);
          stopCamera();
          say('Recognition stopped. Start the camera to try again.');
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  } catch (error) {
    if (version !== cameraVersion) return;
    console.error(error);
    stopCamera();
    setBusy(false);
    if (error.name === 'NotAllowedError') say(androidApp ?
      'Camera access was denied. Allow Camera in Android app settings or try a photo.' :
      'Camera permission was denied. Enable it in your browser or try a photo.');
    else if (error.name === 'NotFoundError') say('No camera found. Connect a camera or try a photo.');
    else if (error.name === 'NotReadableError') say('The camera is unavailable. Close other apps using it or try a photo.');
    else say('Could not start recognition. Close other camera apps and try again.');
  } finally {
    if (version === cameraVersion) {
      cameraStarting = false;
      setBusy(false);
    }
  }
});

flipCamera.addEventListener('click', () => {
  if (busy) return;
  facingMode = facingMode === 'environment' ? 'user' : 'environment';
  flipCamera.textContent = facingMode === 'environment' ? 'Use front camera' : 'Use rear camera';
  if (stream) stopCamera();
  camera.click();
});

window.addEventListener('sign-app-pause', () => {
  if (!stream && !cameraStarting) return;
  stopCamera();
  setBusy(false);
  say('Camera paused. Tap Start camera to resume.');
});

upload.addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const image = file.files[0];
  file.value = '';
  if (image) usePhoto(image);
});

async function usePhoto(image) {
  if (busy) return;
  setBusy(true);
  clearPhoto();
  stopCamera();
  if (typeof image === 'string') photo.src = image;
  else {
    photoUrl = URL.createObjectURL(image);
    photo.src = photoUrl;
  }
  say('Loading photo recognition…');
  try {
    await photo.decode();
    photo.hidden = false;
    placeholder.hidden = true;
    cameraState.textContent = 'Photo';
    const recognizer = await loadModel();
    observe(recognizer.detect(photo), photo.naturalWidth, photo.naturalHeight, performance.now(), true);
  } catch (error) {
    console.error(error);
    say('Could not read the photo or load recognition. Try a JPEG or PNG and reopen the app if needed.');
  } finally {
    setBusy(false);
  }
}

byId('space').addEventListener('click', () => {
  output.value += ' ';
  copyStatus.textContent = 'Added a space.';
});
byId('clear').addEventListener('click', () => {
  stopSpeech();
  output.value = '';
  copyStatus.textContent = 'Transcript cleared.';
});
byId('copy').addEventListener('click', async () => {
  if (!output.value.trim()) {
    copyStatus.textContent = 'The transcript is empty.';
    return;
  }
  try {
    const text = output.value.trimEnd();
    if (window.SignToTextAndroid) window.SignToTextAndroid.copyText(text);
    else await navigator.clipboard.writeText(text);
    copyStatus.textContent = 'Copied to clipboard.';
  } catch {
    output.focus();
    output.select();
    copyStatus.textContent = 'Text selected. Press Ctrl+C or Command+C to copy.';
  }
});
window.addEventListener('pagehide', stopCamera);

const storageKey = 'sign-to-text-isl-v1';
const trainingStatus = byId('training-status');
const capture = byId('capture');
const labelInput = byId('label');
const recognize = byId('recognize');
let hold = createHold(append);
let entries = [];
let learning = false;
let practicing = null;
let latest = null;
let pending = null;
let savedPhoto = false;
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (Array.isArray(saved)) entries = saved;
} catch (error) {
  console.error(error);
}

function updateCapture() {
  recognize.disabled = busy;
  capture.disabled = busy || !learning || !labelInput.value.trim() ||
    !(stream || (latest && !savedPhoto)) || Boolean(pending);
  capture.textContent = pending ? 'Capture scheduled…' : 'Save example';
}

function refresh() {
  const count = entries.filter(entry => entry.samples.length >= 5).length;
  refreshVocabulary();
  byId('ready').textContent = count + (count === 1 ? ' custom sign ready' : ' custom signs ready');
  recognize.textContent = learning ? 'Switch to recognition' : 'Switch to teaching';
  const list = byId('learned');
  list.replaceChildren();
  for (const entry of entries) {
    const item = document.createElement('li');
    item.textContent = entry.label + ' · ' + entry.samples.length + ' saved';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove examples for ' + entry.label);
    remove.onclick = () => {
      cancelCapture();
      entries = entries.filter(other => other !== entry);
      if (practicing === entry) practicing = null;
      persist('Removed examples for ' + entry.label + '.');
    };
    if (entry.samples.length >= 5) {
      const practice = document.createElement('button');
      practice.type = 'button';
      practice.textContent = practicing === entry ? 'End practice' : 'Practice';
      practice.setAttribute('aria-label', practice.textContent + ' ' + entry.label);
      practice.onclick = () => {
        if (busy) return;
        cancelCapture();
        learning = false;
        practicing = practicing === entry ? null : entry;
        hold = createHold(append);
        refresh();
        trainingStatus.textContent = practicing ?
          'Practicing ' + practicing.label + '. Hold your sign or try a fresh photo.' :
          'Recognition mode. Built-in and custom signs are active.';
        if (practicing && latest && !stream) showMatch(true, performance.now());
      };
      item.append(practice);
    }
    item.append(remove);
    list.append(item);
  }
  updateCapture();
}

function persist(message) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(entries));
    trainingStatus.textContent = message;
  } catch (error) {
    console.error(error);
    trainingStatus.textContent = message + ' Examples will last until this tab closes.';
  }
  refresh();
}

let activeVocabulary = builtIn;
function refreshVocabulary() {
  const custom = new Map(entries.filter(entry => entry.samples.length >= 5)
    .map(entry => [entry.label.toLowerCase(), entry]));
  const combined = builtIn.map(entry => {
    const own = custom.get(entry.label.toLowerCase());
    if (!own) return entry;
    custom.delete(entry.label.toLowerCase());
    return { ...entry, personalSamples: own.samples };
  });
  activeVocabulary = combined.concat([...custom.values()]
    .map(entry => ({ label: entry.label, samples: [], personalSamples: entry.samples })));
}

function cancelCapture() {
  if (pending) clearTimeout(pending.timer);
  pending = null;
}

function resetInput() {
  cancelCapture();
  latest = null;
  savedPhoto = false;
  hold = createHold(append);
  updateCapture();
}

function observe(result, width, height, now, still = false) {
  latest = describeHands(result.landmarks, width, height);
  updateCapture();
  if (learning) {
    if (pending) {
      observeCapture(now);
    } else {
      say(latest ? 'Hands in view. Save an example when ready.' : 'Teaching mode. You can schedule a capture before making the sign.');
    }
    return;
  }
  showMatch(still, now);
}

function showMatch(still, now) {
  const sign = practicing ?
    (matchPersonalSign(latest, practicing.samples) ? practicing.label : '') :
    matchSign(latest, activeVocabulary);
  if (still && sign) append(sign);
  const committed = !still && hold(sign, now);
  const statusText = still ? 'Recognized ' + sign + '.' : committed ?
    'Added ' + sign + '. Lower your hands to repeat it.' : 'Detected ' + sign + '. Hold briefly.';
  say(sign ? statusText :
    latest ? (practicing ? 'Hands detected. Try the same hand shape and angle you used in your examples.' :
      'No clear match for this sign.') : 'Show one or two hands clearly.');
}

function observeCapture(now) {
  const seconds = Math.ceil((pending.readyAt - now) / 1000);
  if (seconds > 0) {
    say('Get ready. Capture starts in ' + seconds + (seconds === 1 ? ' second.' : ' seconds.'));
    return;
  }
  if (!latest) {
    pending.visibleSince = null;
    say('Looking for your hands. Bring the entire sign into view.');
    return;
  }
  pending.visibleSince ??= now;
  if (now - pending.visibleSince < 300) {
    say('Hands detected. Keep the sign still.');
    return;
  }
  const save = pending.save;
  cancelCapture();
  save(latest);
}

labelInput.addEventListener('input', updateCapture);

byId('training-form').addEventListener('submit', event => {
  event.preventDefault();
  const label = labelInput.value.trim();
  if (!label || capture.disabled) return;
  let entry = entries.find(item => item.label.toLowerCase() === label.toLowerCase());
  if (entry?.samples.length >= 30) {
    trainingStatus.textContent = 'This sign already has 30 examples.';
    return;
  }
  const save = features => {
    if (!entry) {
      entry = { label, samples: [] };
      entries.push(entry);
    }
    entry.samples.push(features);
    savedPhoto = !stream;
    const remaining = 5 - entry.samples.length;
    const next = remaining > 0 ? ' Add ' + remaining + ' more to start recognition.' : ' This sign is ready.';
    persist('Saved ' + label + ' (' + entry.samples.length + ' saved).' + next + (savedPhoto ? ' Choose another photo to add an example.' : ''));
    say('Saved an example for ' + label + '. ' + (remaining > 0 ? remaining + ' more needed.' : 'Ready to recognize.'));
  };
  if (stream) {
    trainingStatus.textContent = 'Get ready. Then hold your sign until the example is saved.';
    pending = {
      readyAt: performance.now() + 3000,
      visibleSince: null,
      save,
      timer: setTimeout(() => {
        cancelCapture();
        updateCapture();
        trainingStatus.textContent = 'Capture timed out. Keep the entire sign in view and choose Save example to retry.';
        say(trainingStatus.textContent);
      }, 9000)
    };
    updateCapture();
  } else if (latest) save(latest);
});

recognize.addEventListener('click', () => {
  cancelCapture();
  learning = !learning;
  practicing = null;
  hold = createHold(append);
  refresh();
  trainingStatus.textContent = learning ? 'Teaching mode. Save examples to teach a sign.' :
    'Recognition mode. Hold a learned sign or select a photo.';
  if (learning) labelInput.focus();
  if (!learning && latest && !stream) showMatch(true, performance.now());
});
refresh();

for (const entry of builtIn) {
  const card = document.createElement('article');
  const heading = document.createElement('strong');
  heading.textContent = entry.label;
  const image = document.createElement('img');
  image.src = entry.preview;
  image.alt = 'Example hand position for ' + entry.label;
  image.loading = 'lazy';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Try example';
  button.setAttribute('aria-label', 'Try the ' + entry.label + ' example');
  button.addEventListener('click', () => {
    if (busy) return;
    learning = false;
    practicing = null;
    refresh();
    usePhoto(entry.example);
  });
  card.append(heading, image);
  if (entry.example) card.append(button);
  card.dataset.sign = [entry.label, ...(entry.aliases ?? [])].join(' ').toLowerCase();
  byId('built-in').append(card);
}






const vocabularySearch = byId('vocabulary-search');
function filterVocabulary() {
  const query = vocabularySearch.value.trim().toLowerCase();
  let visible = 0;
  for (const card of byId('built-in').children) {
    card.hidden = !card.dataset.sign.includes(query);
    if (!card.hidden) visible++;
  }
  byId('library-count').textContent = visible + (visible === 1 ? ' sign' : ' signs');
  byId('vocabulary-empty').hidden = visible > 0;
}
vocabularySearch.addEventListener('input', filterVocabulary);
filterVocabulary();

if (androidApp) {
  if (document.readyState === 'complete') camera.click();
  else window.addEventListener('load', () => camera.click(), { once: true });
}
