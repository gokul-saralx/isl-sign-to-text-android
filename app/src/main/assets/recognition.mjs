const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const personalMaxDistance = .26;

export function describeHands(landmarks, width, height) {
  if (!landmarks.length || landmarks.length > 2 || !width || !height) return null;
  const aspect = width / height;
  const hands = landmarks.map(hand =>
    hand.map(({ x, y, z }) => ({ x: x * aspect, y, z: z * aspect })))
    .sort((a, b) => a[0].x - b[0].x || a[0].y - b[0].y);
  const scale = hands.reduce((sum, hand) => sum + dist(hand[0], hand[9]), 0) / hands.length;
  if (!Number.isFinite(scale) || scale < .025) return null;
  const origin = hands[0][0];
  return hands.flatMap(hand => hand.flatMap(point => [
    (point.x - origin.x) / scale, (point.y - origin.y) / scale,
    (point.z - hand[0].z) / scale * .45
  ]));
}

function scorePose(features, samples) {
  let closest = Infinity;
  let second = Infinity;
  for (const sample of samples) {
    if (sample.length !== features.length) continue;
    let difference = 0;
    for (let i = 0; i < sample.length; i++) {
      const delta = sample[i] - features[i];
      difference += delta * delta;
    }
    if (difference < closest) {
      second = closest;
      closest = difference;
    } else if (difference < second) {
      second = difference;
    }
  }
  return (Math.sqrt(closest / features.length) + Math.sqrt(second / features.length)) / 2;
}

export function mirroredPose(pose) {
  if (pose.length === 63) return pose.map((value, i) => i % 3 === 0 ? -value : value);
  const x = pose[63], y = pose[64];
  return pose.slice(63).concat(pose.slice(0,63)).map((value, i) => {
    if (i % 3 === 0) return x - value;
    if (i % 3 === 1) return value - y;
    return value;
  });
}

function personalScore(features, samples) {
  return Math.min(scorePose(features, samples), scorePose(mirroredPose(features), samples));
}

export function matchPersonalSign(features, samples) {
  if (!features || samples.length < 5) return false;
  return personalScore(features, samples) <= personalMaxDistance;
}

function bestMatch(ranked, margin) {
  ranked.sort((a, b) => a.score - b.score);
  const [first, next] = ranked;
  if (!first || first.score > first.maxDistance || (next && next.score - first.score < (first.minimumMargin ?? margin))) return '';
  return first.label;
}

export function matchSign(features, entries, minimum = 5) {
  if (!features) return '';
  const ranked = [];
  const personal = [];
  for (const { label, samples, personalSamples, minimumMargin, maxDistance = .22 } of entries) {
    if (samples.length >= minimum) {
      ranked.push({ label, maxDistance, minimumMargin, score: scorePose(features, samples) });
    }
    if (personalSamples?.length >= minimum) {
      personal.push({ label, maxDistance: personalMaxDistance, score: personalScore(features, personalSamples) });
    }
  }
  return bestMatch(personal, .035) || bestMatch(ranked, .055);
}

export function createHold(commit, holdMs = 280, releaseMs = 300) {
  const requiredMatches = 3;
  const missedFrameGraceMs = 220;
  let candidate = '', since = 0, lastMatch = 0, matches = 0;
  let locked = '', releasedAt = null;
  return (sign, now) => {
    if (!sign) {
      if (now - lastMatch > missedFrameGraceMs) candidate = '';
      releasedAt ??= now;
      if (now - releasedAt >= releaseMs) locked = '';
      return false;
    }
    releasedAt = null;
    if (sign !== candidate) {
      candidate = sign;
      since = now;
      matches = 0;
    }
    matches++;
    lastMatch = now;
    if (locked === sign) return true;
    if (matches < requiredMatches || now - since < holdMs) return false;
    locked = sign;
    commit(sign);
    return true;
  };
}
