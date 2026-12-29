import { HALF, BEND, PERIMETER, course, trackDistance, spineX, gateNormals } from './track.mjs';
/* Fixed-step original racing simulation. No dependencies. Coordinates (x,z). */
export const C = Object.freeze({
  radius: BEND,
  straightHalf: HALF,
  roadHalfWidth: 4.4,
  worldRadius: 36,
  innerRail: 21.6,
  outerRail: 30.4,
  hullHalfLength: 1.57,
  hullHalfWidth: 0.9,
  hullMargin: 0.1,
  innerBarrier: 22.6,
  outerBarrier: 29.4,
  respawnCooldown: 5,
  respawnFlash: 1,
  spawnGrace: 0.8,
  contactDuration: 0.45,
  rivalContactRadius: 2.4,
  maxSpeed: 23,
  boostMaxSpeed: 28,
  boostDuration: 1.5,
  boostCooldown: 3,
  boostAccel: 18,
  offSpeed: 8,
  accel: 12,
  brake: 30,
  drag: 1.4,
  steering: 1.08,
  step: 1 / 60,
  laps: 3,
  gates: gateNormals,
});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}
export function createRace() {
  return {
    x: 0,
    z: -C.radius,
    heading: 0,
    speed: 0,
    acceleration: 0,
    elapsed: 0,
    lapStart: 0,
    nextGate: 0,
    lapTimes: [],
    splits: [],
    bestLap: null,
    finished: false,
    offTrack: false,
    rejectedReverse: 0,
    invalidCrossings: 0,
    boostTime: 0,
    boostCooldown: 0,
    boostHeld: false,
    boostIntensity: 0,
    rankProgress: 0,
    safeProgress: 0,
    respawnCooldown: 0,
    respawnFlash: 0,
    respawnHeld: false,
    respawnCount: 0,
    spawnGrace: C.spawnGrace,
    contactTime: 0,
    contactIntensity: 0,
    contactKind: '',
    contactCount: 0,
    rivalContacts: [],
    drifting: false,
    driftSlip: 0,
    lateralSpeed: 0,
  };
}
export const onRoad = (x, z) => Math.abs(trackDistance(x, z) - C.radius) <= C.roadHalfWidth + 1e-9;

// The input recording stays compact and contains only controls, never seeded
// positions. Old triplets are accepted for the baseline assessment; V13 rows
// also carry actual boost enable, drift and contact-physics flags.
export function replayControl(row) {
  return {
    throttle: Number(row?.[0]) || 0,
    brake: Number(row?.[1]) || 0,
    steer: Number(row?.[2]) || 0,
    burstEnabled: row?.[3] === 1 || row?.[3] === true,
    drift: row?.[4] === 1 || row?.[4] === true,
    contactEnabled: row?.[5] === 1 || row?.[5] === true,
  };
}

// Support extent of the actual 3.14m ×1.794m body along the local rail normal.
// The extra 0.10m accounts for tyre envelope and the stadium's curved rail.
export function railBounds(x, z, heading) {
  const foot = spineX(x), dx = x - foot, distance = Math.hypot(dx, z);
  const nx = distance > 1e-9 ? dx/distance : 0;
  const nz = distance > 1e-9 ? z/distance : -1;
  const hx = Math.cos(heading), hz = Math.sin(heading);
  const clearance = C.hullHalfLength * Math.abs(hx*nx + hz*nz)
    + C.hullHalfWidth * Math.abs(hx*nz - hz*nx) + C.hullMargin;
  return {inner:C.innerRail + clearance, outer:C.outerRail - clearance, nx, nz, clearance};
}

// The optional launch burst is enabled only for the live player. Baseline
// inputs and prerecorded ghost inputs omit burstEnabled and retain V8 physics.
function driveExtras(s, input, throttle, brake, steer, dt, off) {
  const held = input.burstEnabled === true && throttle > 0;
  const wasBoosting = s.boostTime > 0;
  if (wasBoosting) {
    s.boostTime = held && brake === 0 && !off ? Math.max(0, s.boostTime - dt) : 0;
    if (s.boostTime < 1e-9) {
      s.boostTime = 0;
      s.boostCooldown = C.boostCooldown;
    }
  } else {
    s.boostCooldown = Math.max(0, s.boostCooldown - dt);
    if (s.boostCooldown < 1e-9) s.boostCooldown = 0;
  }
  if (held && !s.boostHeld && !s.boostTime && !s.boostCooldown && brake === 0 && !off) {
    s.boostTime = C.boostDuration;
  }
  s.boostHeld = held;
  const pushed = s.boostTime > 0 && held && brake === 0 && !off;
  // Strong initial acceleration smoothly decays as the launch window expires.
  s.boostIntensity = pushed ? Math.pow(s.boostTime / C.boostDuration, 1.3) : 0;
  s.drifting = !!input.drift && Math.abs(steer) > 0.05 && s.speed > 4 && !off;
  return { pushed };
}

// The centreline projection uses the straight nearest point, or the angle about
// the relevant semicircle centre. A gate/lap must be credited before progress
// can enter its next sector, so reversing across start or a shortcut cannot
// award a lap/sector. Off-track states freeze their last valid projected rank.
export function raceProgress(s) {
  if (s.finished) return C.laps * PERIMETER;
  const quarter = PERIMETER / C.gates.length;
  const sectors = clamp((s.lapTimes?.length || 0) * C.gates.length + (s.nextGate || 0), 0, C.laps * C.gates.length - 1);
  const start = sectors * quarter, end = start + quarter;
  if (s.offTrack || !onRoad(s.x, s.z)) return clamp(s.rankProgress || start, start, end);
  let raw;
  if (s.x > HALF) {
    const angle = Math.atan2(s.z, s.x - HALF);
    raw = HALF + BEND * (angle + Math.PI / 2);
  } else if (s.x < -HALF) {
    let angle = Math.atan2(s.z, s.x + HALF);
    if (angle < 0) angle += 2 * Math.PI;
    raw = PERIMETER / 2 + HALF + BEND * (angle - Math.PI / 2);
  } else {
    raw = s.z < 0 ? s.x : PERIMETER / 2 - s.x;
  }
  // Unwrap the cyclic projection to the completed sector, not the nearest finish.
  const projected = raw + PERIMETER * Math.round((start + quarter / 2 - raw) / PERIMETER);
  // A projection outside the current legal sector is not eligible to earn
  // its distance (e.g. re-entry after missing a gate).
  return projected < start - 1e-8 || projected > end + 1e-8 ? start : clamp(projected, start, end);
}

export function rankRacers(states) {
  return states.map((state, index) => ({ index, meters: raceProgress(state), state }))
    .sort((a, b) => {
      if (!!a.state.finished !== !!b.state.finished) return a.state.finished ? -1 : 1;
      if (a.state.finished && b.state.finished) return a.state.elapsed - b.state.elapsed || a.index - b.index;
      return b.meters - a.meters || a.index - b.index;
    })
    .map(({ index, meters }, i) => ({ index, meters, rank: i + 1 }));
}

// Final standings use only actual finite race completion times. The three
// rival results come from full deterministic local input replays, never from
// extrapolating their visible position when the live player reaches the line.
export function finalStandings(playerTime, replayTimes) {
  const rivals = Array.isArray(replayTimes) ? replayTimes : [];
  const valid = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  return [playerTime, rivals[0], rivals[1], rivals[2]]
    .map((value, index) => {
      const time = valid(value);
      return { index, time, recorded: index > 0 && time !== null };
    })
    .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || a.index - b.index)
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

// The live-player recovery and contact effects advance on fixed simulation
// time. They never use wall time and are not part of prerecorded ghost inputs.
function tickRaceEvents(s, input, dt) {
  const oldContact = s.contactTime;
  s.contactTime = Math.max(0, oldContact - dt);
  if (s.contactTime < 1e-8) {
    s.contactTime = s.contactIntensity = 0;
    s.contactKind = '';
  } else if (oldContact > 0) s.contactIntensity *= s.contactTime / oldContact;
  s.spawnGrace = Math.max(0, s.spawnGrace - dt);
  s.respawnFlash = Math.max(0, s.respawnFlash - dt);
  s.respawnCooldown = Math.max(0, s.respawnCooldown - dt);
  if (s.respawnCooldown < 1e-8) s.respawnCooldown = 0;
  const requested = input.respawn === true;
  const edge = requested && !s.respawnHeld;
  s.respawnHeld = requested;
  if (!edge || s.respawnCooldown > 0) return false;
  // Legal checkpoint counts never change. The target cannot be ahead of the
  // formerly validated projection, is in the current scored sector, and never
  // lands exactly on the next uncredited gate.
  const quarter = PERIMETER / C.gates.length;
  const floor = ((s.lapTimes?.length || 0) * C.gates.length + s.nextGate) * quarter;
  const before = raceProgress(s);
  const target = clamp(Math.min(s.safeProgress, before), floor, floor + quarter - 0.05);
  const point = course(target);
  s.x = point.x;
  s.z = point.z;
  s.heading = angleDiff(point.normal + Math.PI / 2, 0);
  s.speed = s.acceleration = s.lateralSpeed = s.driftSlip = 0;
  s.drifting = s.offTrack = false;
  if (s.boostTime > 0) s.boostCooldown = C.boostCooldown;
  s.boostTime = s.boostIntensity = 0;
  s.boostHeld = input.burstEnabled === true && (Number(input.throttle) || 0) > 0;
  s.rankProgress = s.safeProgress = target;
  s.contactTime = s.contactIntensity = 0;
  s.contactKind = '';
  s.rivalContacts = [];
  s.respawnFlash = C.respawnFlash;
  s.respawnCooldown = C.respawnCooldown;
  s.spawnGrace = C.spawnGrace;
  s.respawnCount++;
  // A respawn is not a swept motion; only the clock advances this frame.
  s.elapsed += dt;
  return true;
}

function updateSafePosition(s) {
  if (!onRoad(s.x, s.z)) return;
  const progress = raceProgress(s);
  s.rankProgress = progress;
  const point = course(progress);
  const angle = point.normal + Math.PI / 2;
  // Only record positions safely within the lane and facing the correct way.
  if (Math.abs(trackDistance(s.x, s.z) - C.radius) <= C.roadHalfWidth - 0.4 &&
      Math.abs(angleDiff(s.heading, angle)) < Math.PI * 0.45) s.safeProgress = progress;
}

function impact(s, kind, intensity) {
  // A continuous scrape or overlap is one contact, not 60 impacts per second.
  if (s.contactTime > 0) return;
  s.contactTime = C.contactDuration;
  s.contactIntensity = clamp(intensity, 0.2, 1);
  s.contactKind = kind;
  s.contactCount++;
}

function applyLiveContact(s, input, x0, z0) {
  if (input.contactEnabled !== true) return;
  const foot = spineX(s.x);
  const distance = trackDistance(s.x,s.z);
  const bounds = railBounds(s.x,s.z,s.heading);
  if (distance > bounds.outer || distance < bounds.inner) {
    const outer = distance > bounds.outer;
    const {nx,nz} = bounds;
    // Physical velocity includes the lateral component that persists in a drift.
    const hx = Math.cos(s.heading), hz = Math.sin(s.heading);
    const vx = hx*s.speed - hz*s.lateralSpeed;
    const vz = hz*s.speed + hx*s.lateralSpeed;
    const inwardX = outer ? -nx : nx, inwardZ = outer ? -nz : nz;
    const alongInward = vx*inwardX + vz*inwardZ;
    if (alongInward < -1e-6) {
      // Reflect the incoming normal with restitution 0.40; tangent component
      // retains its direction. Speed is additionally reduced by the collision.
      const rx = vx - 1.4*alongInward*inwardX, rz = vz - 1.4*alongInward*inwardZ;
      s.heading = angleDiff(Math.atan2(rz,rx), 0);
      impact(s, outer ? 'outer' : 'inner', 0.28 + Math.abs(alongInward)/16);
      s.speed = Math.min(C.offSpeed, Math.hypot(rx,rz)*0.66);
      s.lateralSpeed = s.driftSlip = 0;
      s.drifting = false;
      if (s.boostTime > 0) s.boostCooldown = C.boostCooldown;
      s.boostTime = s.boostIntensity = 0;
    } else {
      // Already outside (injected invalid test state) or turning while touching.
      // Clamp to a legal road position without awarding a gate or artificial speed.
      s.speed = Math.min(s.speed,C.offSpeed);
    }
    // Recompute support after heading changes; the centre must remain in the
    // asphalt corridor even when the front/rear of an angled car hits the wall.
    const adjusted = railBounds(s.x,s.z,s.heading);
    const boundary = outer ? adjusted.outer : adjusted.inner;
    s.x = foot + nx*boundary;
    s.z = nz*boundary;
  }
  const rivals = Array.isArray(input.rivals) ? input.rivals : [];
  const overlaps = [];
  for (let i = 0; i < rivals.length; i++) {
    const rival = rivals[i]?.state || rivals[i];
    if (!rival || rival.finished || !Number.isFinite(rival.x) || !Number.isFinite(rival.z)) continue;
    const dx = s.x - rival.x, dz = s.z - rival.z;
    const distance = Math.hypot(dx, dz);
    if (distance > C.rivalContactRadius) continue;
    overlaps.push(i);
    // Launch overlaps, teleport overlaps and ongoing contacts are harmless.
    // Only a newly entered overlap caused by the player's approach can bump.
    if (s.spawnGrace > 0 || s.contactTime > 0 || s.rivalContacts.includes(i) ||
        Math.hypot(x0 - rival.x, z0 - rival.z) <= C.rivalContactRadius ||
        distance < 1e-6 || s.speed < 2) continue;
    const hx = Math.cos(s.heading), hz = Math.sin(s.heading);
    const nx = dx / distance, nz = dz / distance;
    const approaching = -(hx * nx + hz * nz);
    if (approaching <= 0.15) continue;
    const otherSpeed = Number.isFinite(rival.speed) ? rival.speed : 0;
    const otherHeading = Number.isFinite(rival.heading) ? rival.heading : s.heading;
    const relative = Math.max(0, -(s.speed * hx - otherSpeed * Math.cos(otherHeading)) * nx -
                                 (s.speed * hz - otherSpeed * Math.sin(otherHeading)) * nz);
    if (relative < 1.2) continue;
    const severity = clamp(relative / 16, 0.2, 1);
    impact(s, 'rival', severity);
    const side = hx * nz - hz * nx;
    s.heading = angleDiff(s.heading + Math.sign(side || 1) * 0.12 * severity, 0);
    s.speed *= 1 - 0.22 * severity;
    if (s.boostTime > 0) s.boostCooldown = C.boostCooldown;
    s.boostTime = s.boostIntensity = 0;
  }
  s.rivalContacts = overlaps;
  // A rival's mild yaw impulse can change hull clearance. Keep the corrected
  // body within the same rail faces before rendering this frame.
  const finalBounds = railBounds(s.x,s.z,s.heading);
  const finalR = trackDistance(s.x,s.z);
  const legalR = clamp(finalR,finalBounds.inner,finalBounds.outer);
  if (Math.abs(legalR-finalR)>1e-9) {
    s.x = spineX(s.x) + finalBounds.nx*legalR;
    s.z = finalBounds.nz*legalR;
  }
}

// Simplified lateral traction model: the body yaws immediately, but velocity has
// inertia. During a handbrake turn, reduced grip lets the velocity lag the nose;
// normal grip damps the lateral component exponentially as the driver releases.
function moveWithTraction(s, steer, dt, off) {
  if (s.drifting) {
    const wanted = -steer * Math.min(7.5, s.speed * 0.42);
    s.lateralSpeed += (wanted - s.lateralSpeed) * (1 - Math.exp(-5 * dt));
  } else if (s.lateralSpeed) {
    s.lateralSpeed *= Math.exp(-11 * dt);
    if (Math.abs(s.lateralSpeed) < 0.015 || off || s.speed === 0) s.lateralSpeed = 0;
  }
  s.driftSlip = s.lateralSpeed ? Math.atan2(s.lateralSpeed, Math.max(s.speed, 0.1)) : 0;
  // Preserve the original path arithmetic when optional drift is not in use.
  s.x += Math.cos(s.heading) * s.speed * dt;
  s.z += Math.sin(s.heading) * s.speed * dt;
  if (s.lateralSpeed) {
    s.x -= Math.sin(s.heading) * s.lateralSpeed * dt;
    s.z += Math.cos(s.heading) * s.lateralSpeed * dt;
  }
}

export function stepRace(s, input = {}, dt = C.step) {
  if (s.finished) return s;
  dt = clamp(dt, 0, 0.05);
  if (tickRaceEvents(s, input, dt)) return s;
  const throttle = clamp(Number(input.throttle) || 0, 0, 1),
    brake = clamp(Number(input.brake) || 0, 0, 1),
    steer = clamp(Number(input.steer) || 0, -1, 1);
  const speed0 = s.speed;
  const x0 = s.x,
    z0 = s.z,
    elapsed0 = s.elapsed;
  const off = !onRoad(s.x, s.z);

  const { pushed } = driveExtras(s, input, throttle, brake, steer, dt, off);
  // Ease overspeed back to the normal limit after a boost without changing the
  // baseline acceleration/braking equation for regular inputs.
  const speedLimit = off ? C.offSpeed : pushed ? C.boostMaxSpeed :
    Math.max(C.maxSpeed, s.speed - 7 * dt);
  s.speed = clamp(
    s.speed + (C.accel * throttle - C.brake * brake - C.drag - (off ? 9 : 0)
      + (C.boostAccel * throttle * s.boostIntensity) - (s.drifting ? 4.6 : 0)) * dt,
    0,
    speedLimit
  );

  const rate = C.steering * (0.36 + 0.64 * clamp(s.speed / 14, 0, 1));
  s.heading = angleDiff(s.heading + steer * rate * (s.drifting ? 1.18 : 1) * dt, 0);
  moveWithTraction(s, steer, dt, off);
  applyLiveContact(s, input, x0, z0);
  // Physical outer arena boundary, preserving steer and allowing a return to the road.
  const foot = spineX(s.x),
    r = trackDistance(s.x, s.z);
  if (r > C.worldRadius) {
    s.x = foot + ((s.x - foot) * C.worldRadius) / r;
    s.z *= C.worldRadius / r;
    s.speed = Math.min(s.speed, C.offSpeed);
  }
  s.elapsed += dt;
  s.offTrack = !onRoad(s.x, s.z);
  if (s.offTrack) {
    s.speed = Math.min(s.speed, C.offSpeed);
    s.lateralSpeed = s.driftSlip = 0;
    s.drifting = false;
    if (s.boostTime > 0) s.boostCooldown = C.boostCooldown;
    s.boostTime = s.boostIntensity = 0;
  }
  // Intersect the swept segment with each finite radial gate, in road coordinates.
  // (normal, tangent) pairs are exact for the four cardinal gates. The negative
  // half-axis belongs to the opposite gate. Excluding t=0 prevents double hits.
  for (let g = 0; g < C.gates.length && !(off && input.contactEnabled === true); g++) {
    const [nx, nz] = C.gates[g];
    const start = z0 * nx - x0 * nz,
      end = s.z * nx - s.x * nz;
    if (!((start < 0 && end >= 0) || (start > 0 && end <= 0))) continue;
    const t = start / (start - end);
    const px = x0 + (s.x - x0) * t,
      pz = z0 + (s.z - z0) * t;
    if (px * nx + pz * nz <= (nx ? HALF : 0)) continue;
    if (!onRoad(px, pz)) {
      s.invalidCrossings++;
      continue;
    }
    if (start > 0) {
      s.rejectedReverse++;
      continue;
    }
    if (g !== s.nextGate) {
      s.invalidCrossings++;
      continue;
    }
    const at = elapsed0 + dt * t;
    s.splits.push(at);
    s.nextGate++;
    if (s.nextGate === C.gates.length) {
      s.lapTimes.push(at - s.lapStart);
      s.lapStart = at;
      s.bestLap = Math.min(...s.lapTimes);
      s.nextGate = 0;
      if (s.lapTimes.length === C.laps) {
        s.finished = true;
        s.elapsed = at;
        s.speed = 0;
        s.boostTime = s.boostCooldown = s.boostIntensity = s.lateralSpeed = s.driftSlip = 0;
        s.boostHeld = s.drifting = false;
        s.respawnCooldown = s.respawnFlash = s.contactTime = s.contactIntensity = s.spawnGrace = 0;
        s.respawnHeld = false;
        s.contactKind = '';
        s.rivalContacts = [];
        s.x = px;
        s.z = pz;
        s.offTrack = false;
        break;
      }
    }
  }
  if (!s.offTrack) updateSafePosition(s);
  s.acceleration = s.finished || !dt ? 0 : (s.speed-speed0)/dt;
  return s;
}
// Reference agent controller: follows a tangent on each straight and adds curvature only on bends.
// The ghost stores only this controller's precomputed input records, not race outcomes.
export function followTrack(s, target = 20) {
  const theta = Math.atan2(s.z, s.x - spineX(s.x)),
    r = trackDistance(s.x, s.z);
  const wanted = theta + Math.PI / 2 + clamp((r - C.radius) * 0.16, -0.65, 0.65);
  const err = angleDiff(wanted, s.heading);
  const curvature = Math.abs(s.x) > HALF ? s.speed / C.radius : 0;
  const base = C.steering * (0.36 + 0.64 * clamp(s.speed / 14, 0, 1));
  return {
    throttle: s.speed < target ? 1 : 0.13,
    brake: s.speed > target + 1 ? 0.16 : 0,
    steer: clamp((curvature + err * 4.5) / base, -1, 1),
  };
}
export function formatTime(v) {
  if (v == null) return '—';
  const ms = Math.floor(v * 1000 + 1e-6),
    min = Math.floor(ms / 60000);
  return `${String(min).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

// Distribute sub-millisecond remainders to the nearest laps so the printed lap
// times add up to the exact displayed finish time. Raw clocks never change.
export function scoredLaps(laps) {
  const ms = laps.map((t) => t * 1000),
    rows = ms.map((t) => Math.floor(t + 1e-6));
  const difference =
    Math.floor(laps.reduce((a, b) => a + b, 0) * 1000 + 1e-6) - rows.reduce((a, b) => a + b, 0);
  const order = ms.map((t, i) => ({ i, part: t - rows[i] })).sort((a, b) => b.part - a.part);
  for (let j = 0; j < difference; j++) rows[order[j].i]++;
  return rows.map((v) => v / 1000);
}
