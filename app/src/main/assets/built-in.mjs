import catalog from './vocabulary.json' with { type: 'json' };
import { mirroredPose } from './recognition.mjs';

function rotatePose(pose, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotated = [];
  for (let i = 0; i < pose.length; i += 3) {
    const x = pose[i];
    const y = pose[i + 1];
    rotated.push(x * cos - y * sin, x * sin + y * cos, pose[i + 2]);
  }
  return rotated;
}

function prepareEntry(entry) {
  if (entry.augmentation === 'none') return entry;
  const withMirrors = entry.samples.concat(entry.samples.map(mirroredPose));
  if (entry.augmentation === 'mirror') return { ...entry, samples: withMirrors };
  const angle = entry.label === 'C' ? .20 : .14;
  return {
    ...entry,
    samples: withMirrors.concat(withMirrors.flatMap(pose => [
      rotatePose(pose, -angle), rotatePose(pose, angle)
    ]))
  };
}

export const builtIn = catalog.entries.map(prepareEntry);
