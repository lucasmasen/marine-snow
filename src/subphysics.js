// Rigid-body model of the submersible. Pure: no rendering, no DOM.
// World frame: x east, y up (surface at 0), z south. Heading 0 = north, 90 = east (radians inside).

import { densityAt, gaugePressureBar, G } from './ocean.js';

export const SUB = {
  name: 'DSV Otter',
  crew: 3,
  ratedDepth: 3300,          // m
  baseMass: 9000,            // kg. Vehicle, crew and fixed gear, without droppable weights or ballast water
  descentWeightKg: 100,      // each. Two carried; dropped to stop the descent
  ascentWeightKg: 100,       // each. Two carried; dropped to start the ascent
  vbCapacity: 300,           // kg of seawater the variable ballast tanks hold. Less than the lift left with every
                             // weight gone, so a sub that has lost power still floats home with the tanks full
  vbRate: 5,                 // kg/s pump rate
  mbtLift: 650,              // kg of lift from air in the main ballast tanks (surface freeboard)
  mbtVentTime: 12,           // s to flood
  mbtBlowTime: 20,           // s to blow dry
  mbtBlowMaxDepth: 40,       // m. High-pressure air cannot clear the tanks deeper than this
  compressibility: 2.6e-5,   // fractional volume lost per bar. Stiffer than seawater, so lift grows with depth
  trimDepth: 600,            // neutrally buoyant here with trimVb aboard, ascent weights on, descent weights off
  trimVb: 150,
  // hydrodynamics
  cdaFwd: 2.3, cdaSide: 6.5, cdaVert: 10.5,       // drag area Cd*A, m^2
  addedFwd: 0.12, addedSide: 0.6, addedVert: 0.55, // added-mass fractions
  thrustFwd: 1800, thrustRev: 1200, thrustSide: 650, thrustVert: 800,   // N
  thrusterLag: 0.35,          // s
  yawTorque: 2200, yawInertia: 14000, yawDragQuad: 16000, yawDragLin: 900,
  // power, kW
  batteryKWh: 42,
  hotelKW: 0.9,
  lightsKW: [0, 0.35, 1.1],
  thrFwdKW: 5.0, thrSideKW: 2.2, thrVertKW: 3.0, thrYawKW: 1.2, pumpKW: 0.7, sonarKW: 0.12,
  lifeSupportHours: 72,
  safeLanding: 0.5,           // m/s. Touch down faster than this and the frame takes damage. Driving down at full
                              // thrust, a few kilograms heavy, lands at about 0.44
  // shape, metres from the vehicle origin
  skid: 1.35, top: 1.55, noseReach: 2.3, sideReach: 1.45, height: 3.0,
};

// Hull volume that makes the trim condition exactly neutral.
export function hullVolume() {
  const m = SUB.baseMass + SUB.trimVb + 2 * SUB.ascentWeightKg;
  const p = gaugePressureBar(SUB.trimDepth);
  return m / (densityAt(SUB.trimDepth) * (1 - SUB.compressibility * p));
}
const V0 = hullVolume();

// Ballasted before launch for a dive to `depth` metres: with the descent weights gone at the bottom, the sub is left
// `heavy` kilograms heavy there, so it settles instead of floating back up. (The page's own launch: main.js startDive.)
export function ballastFor(s, depth, heavy = 26) {
  const probe = { ...s, y: -depth, descentWeights: 0, mbt: 0 };
  for (let i = 0; i < 40; i++) probe.vb = Math.min(SUB.vbCapacity, Math.max(0, probe.vb + netBuoyancyKg(probe)));
  s.vb = Math.min(SUB.vbCapacity, probe.vb + heavy);
  return s;
}

export function createSub(x = 0, z = 0, heading = 0) {
  return {
    x, y: -1.3, z, vx: 0, vy: 0, vz: 0,
    yaw: heading, yawRate: 0, pitch: 0, roll: 0,
    thrF: 0, thrS: 0, thrV: 0, thrY: 0,
    vb: SUB.trimVb, descentWeights: 2, ascentWeights: 2,
    mbt: 1, mbtTarget: 1,
    battery: SUB.batteryKWh, lights: 2, sonarOn: true, powerKW: 0, dead: false,
    hull: 100, grounded: false, altitude: Infinity,
    hover: false, hoverY: 0, vbHome: null,
    t: 0, maxDepth: 0, distance: 0, impacts: 0,
    log: [], floor: [], _logT: 0, events: [],
  };
}

export const depthOf = (s) => Math.max(0, -s.y);

export function totalMass(s) {
  return SUB.baseMass + s.vb + s.descentWeights * SUB.descentWeightKg + s.ascentWeights * SUB.ascentWeightKg;
}

// Mass of water displaced, kg, including air in the main ballast tanks.
export function displacedMass(s) {
  const depth = depthOf(s);
  const emerged = Math.min(1, Math.max(0, (s.y + SUB.top) / SUB.height));   // fraction above the surface
  const hull = densityAt(depth) * V0 * (1 - SUB.compressibility * gaugePressureBar(depth));
  return (hull + s.mbt * SUB.mbtLift) * (1 - emerged);
}

// Net buoyancy in kg-equivalent. Positive floats, negative sinks.
export const netBuoyancyKg = (s) => displacedMass(s) - totalMass(s);

// ---- pilot actions ----------------------------------------------------------------------
export function ventBallast(s) { if (s.mbtTarget !== 0) { s.mbtTarget = 0; s.events.push({ type: 'vent' }); return true; } return false; }
export function blowBallast(s) {
  if (depthOf(s) > SUB.mbtBlowMaxDepth) { s.events.push({ type: 'blowRefused' }); return false; }
  if (s.mbtTarget !== 1) { s.mbtTarget = 1; s.events.push({ type: 'blow' }); return true; }
  return false;
}
export function dropDescentWeight(s) {
  if (s.descentWeights <= 0) return false;
  s.descentWeights--; s.events.push({ type: 'weight', kind: 'descent', left: s.descentWeights });
  return true;
}
export function dropAscentWeight(s) {
  if (s.ascentWeights <= 0) return false;
  s.ascentWeights--; s.events.push({ type: 'weight', kind: 'ascent', left: s.ascentWeights });
  // The ascent has begun. Remember how much trim water was aboard, and let go of depth hold: left on,
  // the autopilot would pump in the weight just dropped and keep the sub exactly where it was.
  if (s.vbHome === null) s.vbHome = s.vb;
  if (s.hover) { s.hover = false; s.events.push({ type: 'hover', on: false, auto: true }); }
  return true;
}
export function toggleHover(s) {
  if (!s.hover && (s.battery <= 0 || s.dead)) return false;      // nothing to hold it with
  s.hover = !s.hover; s.hoverY = s.y;
  s.events.push({ type: 'hover', on: s.hover });
  return s.hover;
}

const approach = (v, target, rate, dt) => (v < target ? Math.min(target, v + rate * dt) : Math.max(target, v - rate * dt));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Advance one step. input: { fwd, side, vert, yaw, pump } each -1..1 (pump: +1 takes water in, heavier).
// env: { heightAt(x, z) -> seabed y, current(depth, out) -> [vx, vz] water velocity }.
export function stepSub(s, input, dt, env) {
  const depth = depthOf(s);
  const powered = s.battery > 0 && !s.dead;

  // --- commands, autopilot ---
  let cF = powered ? clamp(input.fwd || 0, -1, 1) : 0;
  let cS = powered ? clamp(input.side || 0, -1, 1) : 0;
  let cV = powered ? clamp(input.vert || 0, -1, 1) : 0;
  let cY = powered ? clamp(input.yaw || 0, -1, 1) : 0;
  let pump = powered ? clamp(input.pump || 0, -1, 1) : 0;

  if (s.hover && powered) {
    if (cV !== 0) {
      s.hoverY = s.y + s.vy * 1.5;            // pilot is flying it; re-capture depth when released
    } else {
      const err = s.hoverY - s.y;
      cV = clamp(err * 0.9 - s.vy * 3.2, -1, 1);
      // trim the ballast so the thrusters do not have to hold the load
      // (not while the skids rest on the bottom: the ground is carrying the load, and pumping against it
      // would fill the tank and pin the sub)
      // Far from the hold depth it trims too, whenever the thrusters are working and still not closing
      // on it: a sub much too light or too heavy would otherwise drift away for ever at full thrust.
      const closing = Math.sign(err) * s.vy;
      if (pump === 0 && !s.grounded && Math.abs(s.thrV) > 0.12 && (Math.abs(err) < 3 || closing < 0.05)) pump = s.thrV > 0 ? -1 : 1;
    }
  } else if (powered && pump === 0 && s.vbHome !== null && s.vb > s.vbHome) {
    // On the way up with the hold released: pump out whatever a stop took on, so the sub goes on rising.
    pump = -1;
  }

  const k = Math.min(1, dt / SUB.thrusterLag);
  s.thrF += (cF - s.thrF) * k;
  s.thrS += (cS - s.thrS) * k;
  s.thrV += (cV - s.thrV) * k;
  s.thrY += (cY - s.thrY) * k;

  // --- ballast ---
  if (pump !== 0) s.vb = clamp(s.vb + pump * SUB.vbRate * dt, 0, SUB.vbCapacity);
  if (s.mbt !== s.mbtTarget) {
    s.mbt = approach(s.mbt, s.mbtTarget, 1 / (s.mbtTarget < s.mbt ? SUB.mbtVentTime : SUB.mbtBlowTime), dt);
  }

  // --- forces ---
  const rho = densityAt(depth);
  const m = totalMass(s);
  const cur = env.current ? env.current(depth, _cur) : _zero;
  const sinY = Math.sin(s.yaw), cosY = Math.cos(s.yaw);
  const fx = sinY, fz = -cosY;           // forward
  const rx = cosY, rz = sinY;            // starboard
  const wx = s.vx - cur[0], wz = s.vz - cur[1];
  const uF = wx * fx + wz * fz, uR = wx * rx + wz * rz, uV = s.vy;

  const tF = (s.thrF >= 0 ? SUB.thrustFwd : SUB.thrustRev) * s.thrF;
  const tS = SUB.thrustSide * s.thrS;
  const tV = SUB.thrustVert * s.thrV;
  const dF = -0.5 * rho * SUB.cdaFwd * Math.abs(uF) * uF;
  const dR = -0.5 * rho * SUB.cdaSide * Math.abs(uR) * uR;
  const dV = -0.5 * rho * SUB.cdaVert * Math.abs(uV) * uV;
  const lift = (displacedMass(s) - m) * G;

  const aF = (tF + dF) / (m * (1 + SUB.addedFwd));
  const aR = (tS + dR) / (m * (1 + SUB.addedSide));
  const aV = (tV + dV + lift) / (m * (1 + SUB.addedVert));

  s.vx += (aF * fx + aR * rx) * dt;
  s.vz += (aF * fz + aR * rz) * dt;
  s.vy += aV * dt;

  const torque = SUB.yawTorque * s.thrY - SUB.yawDragQuad * Math.abs(s.yawRate) * s.yawRate - SUB.yawDragLin * s.yawRate;
  s.yawRate += (torque / SUB.yawInertia) * dt;
  s.yaw += s.yawRate * dt;
  if (s.yaw > Math.PI) s.yaw -= 2 * Math.PI; else if (s.yaw < -Math.PI) s.yaw += 2 * Math.PI;

  const px = s.x, pz = s.z;
  s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;

  // cosmetic attitude: nose dips under thrust, leans into turns
  const pitchT = clamp(-aF * 0.9 + s.vy * 0.05, -0.14, 0.14);
  const rollT = clamp(-s.yawRate * 0.22 * (0.4 + Math.abs(uF)) - aR * 0.6, -0.12, 0.12);
  s.pitch += (pitchT - s.pitch) * Math.min(1, dt * 1.6);
  s.roll += (rollT - s.roll) * Math.min(1, dt * 1.6);

  // --- seabed ---
  s.grounded = false;
  if (env.heightAt) {
    const h = env.heightAt(s.x, s.z);
    const floor = h + SUB.skid;
    if (s.y < floor) {
      const hit = -s.vy;
      s.y = floor;
      if (s.hover && s.hoverY < floor) s.hoverY = floor;      // never hold a depth that is under the mud
      if (hit > SUB.safeLanding) {
        const dmg = Math.min(40, (hit - SUB.safeLanding) * 60);
        s.hull = Math.max(0, s.hull - dmg); s.impacts++;
        s.events.push({ type: 'impact', speed: hit, damage: dmg, where: 'bottom' });
      } else if (hit > 0.06) {
        s.events.push({ type: 'touchdown', speed: hit });
      }
      s.vy = hit > 0.5 ? hit * 0.12 : 0;
      const fr = Math.max(0, 1 - 2.5 * dt);
      s.vx *= fr; s.vz *= fr;
      s.grounded = true;
    }
    // walls and outcrops: probe a ring around the hull at belly height
    const belly = s.y - 0.45;
    for (let i = 0; i < 4; i++) {
      const dx = i === 0 ? fx : i === 1 ? -fx : i === 2 ? rx : -rx;
      const dz = i === 0 ? fz : i === 1 ? -fz : i === 2 ? rz : -rz;
      const reach = i < 2 ? SUB.noseReach : SUB.sideReach;
      const hp = env.heightAt(s.x + dx * reach, s.z + dz * reach);
      const over = hp - belly;
      if (over > 0) {
        const into = s.vx * dx + s.vz * dz;
        if (into > 0) {
          if (into > 0.25) {
            const dmg = Math.min(35, (into - 0.25) * 20);
            s.hull = Math.max(0, s.hull - dmg); s.impacts++;
            s.events.push({ type: 'impact', speed: into, damage: dmg, where: 'wall' });
          }
          s.vx -= dx * into * 1.15; s.vz -= dz * into * 1.15;
        }
        const push = Math.min(0.6, over) * Math.min(1, dt * 4);
        s.x -= dx * push; s.z -= dz * push;
      }
    }
    s.altitude = s.y - SUB.skid - env.heightAt(s.x, s.z);
  }

  // --- anything afloat overhead: the ship. Under her it is a ceiling, beside her a wall. ---
  if (env.fend) {
    // felt at the sub's nose, tail and both sides, and at its middle: whichever is furthest into her
    let h = null;
    for (let i = 0; i < 5; i++) {
      const dx = i === 0 ? fx : i === 1 ? -fx : i === 2 ? rx : i === 3 ? -rx : 0;
      const dz = i === 0 ? fz : i === 1 ? -fz : i === 2 ? rz : i === 3 ? -rz : 0;
      const reach = i < 2 ? SUB.noseReach : SUB.sideReach;
      const g = env.fend(s.x + dx * reach, s.y + SUB.top, s.z + dz * reach, 0, _fend[i]);
      if (g && (!h || g.by > h.by)) h = g;
    }
    if (h) {
      const into = -(s.vx * h.nx + s.vy * h.ny + s.vz * h.nz);
      if (into > 0) {
        if (into > 0.25) {
          const dmg = Math.min(35, (into - 0.25) * 20);
          s.hull = Math.max(0, s.hull - dmg); s.impacts++;
          s.events.push({ type: 'impact', speed: into, damage: dmg, where: 'ship' });
        }
        s.vx += h.nx * into * 1.15; s.vy += h.ny * into * 1.15; s.vz += h.nz * into * 1.15;
      }
      const push = Math.min(0.6, h.by) * Math.min(1, dt * 4);
      s.x += h.nx * push; s.y += h.ny * push; s.z += h.nz * push;
      if (s.hover && h.ny < 0 && s.hoverY > s.y) s.hoverY = s.y;      // never hold a depth that is inside her
    }
  }

  // surface: nothing leaves the water
  if (s.y > 0.4) { s.y = 0.4; if (s.vy > 0) s.vy = 0; }

  // --- power ---
  const p = SUB.hotelKW + SUB.lightsKW[s.lights] * (powered ? 1 : 0)
    + SUB.thrFwdKW * Math.abs(s.thrF) ** 1.5 + SUB.thrSideKW * Math.abs(s.thrS) ** 1.5
    + SUB.thrVertKW * Math.abs(s.thrV) ** 1.5 + SUB.thrYawKW * Math.abs(s.thrY) ** 1.5
    + (pump !== 0 ? SUB.pumpKW : 0) + (s.sonarOn ? SUB.sonarKW : 0);
  s.powerKW = powered ? p : 0;
  if (powered) {
    s.battery = Math.max(0, s.battery - (p * dt) / 3600);
    if (s.battery <= 0) {
      // fail-safe: with the bus dead the weight releases open
      s.events.push({ type: 'powerLost' });
      while (s.descentWeights > 0) s.descentWeights--;
      while (s.ascentWeights > 0) s.ascentWeights--;
      s.lights = 0; s.sonarOn = false; s.hover = false;
    }
  }

  // --- bookkeeping ---
  s.t += dt;
  s.distance += Math.hypot(s.x - px, s.z - pz);
  const d = depthOf(s);
  if (d > s.maxDepth) s.maxDepth = d;
  s._logT -= dt;
  // the log: time and depth, and beside it how deep the seabed is under the sub, for the chart in the report
  if (s._logT <= 0) { s._logT = 5; s.log.push(s.t, d); s.floor.push(env.heightAt ? -env.heightAt(s.x, s.z) : NaN); }
  return s;
}

// Carry the sub to a point at a given speed, with none of the forces above: the quick dive (drop.js)
// flies it down a line it has worked out for itself. The books are kept as stepSub keeps them (the
// clock, the depth log, the deepest point, the height over the seabed), so the report and the sound
// still have a dive to read. It never puts the sub in the mud or out of the water.
export function carry(s, x, y, z, dt, env) {
  const px = s.x, py = s.y, pz = s.z;
  const floor = env.heightAt(x, z) + SUB.skid + 0.3;
  s.x = x; s.z = z; s.y = Math.min(0.4, Math.max(floor, y));
  const k = dt > 0 ? 1 / dt : 0;
  s.vx = (s.x - px) * k; s.vy = (s.y - py) * k; s.vz = (s.z - pz) * k;
  s.yawRate = 0; s.pitch = 0; s.roll = 0;
  s.thrF = s.thrS = s.thrV = s.thrY = 0;
  s.hover = true; s.hoverY = s.y; s.grounded = false;
  s.altitude = s.y - SUB.skid - env.heightAt(s.x, s.z);
  s.t += dt;
  s.distance += Math.hypot(s.x - px, s.z - pz);
  const d = depthOf(s);
  if (d > s.maxDepth) s.maxDepth = d;
  s._logT -= dt;
  if (s._logT <= 0) { s._logT = 5; s.log.push(s.t, d); s.floor.push(-env.heightAt(s.x, s.z)); }
  return s;
}

const _zero = [0, 0];
const _fend = [{}, {}, {}, {}, {}];
const _cur = [0, 0];

// Steady sink or rise rate (m/s, positive up) the sub would settle at with no thrust.
export function terminalVerticalSpeed(s) {
  const f = netBuoyancyKg(s) * G;
  const v = Math.sqrt((2 * Math.abs(f)) / (densityAt(depthOf(s)) * SUB.cdaVert));
  return f >= 0 ? v : -v;
}
