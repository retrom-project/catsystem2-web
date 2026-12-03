// SPDX-License-Identifier: MPL-2.0
import { f, integer, delta } from './common.mjs';

/** @typedef {{age: number, mark: number, mode: number, spin: number, velocity: Float32Array}} HappyParticleState */

function opacity(particle, value) {
  const alpha = (integer(value) & 255) << 24;
  for (const vertex of particle.vertices) vertex.color = (alpha | 0xffffeb) >>> 0;
}

function reset(instance, index) {
  const state = instance.state,
    record = state.particles[index],
    particle = instance.particle(index),
    host = instance.host;
  particle.base.x = f(instance.parameters.width * 0.5);
  particle.base.y = f(instance.parameters.height * 0.5);
  particle.scale.set([state.size, state.size, 1]);
  particle.pos.set([state.x, state.y, f(host.frand() * 50)]);
  particle.rot.set([0, 0, 0]);
  opacity(particle, 0);
  const sign = host.rand() & 1 ? 1 : -1;
  record.spin = f(f(f(host.frand() * f(0.02)) + f(0.02)) * sign);
  record.age = 0;
  record.mode = 0;
  // The native retry bound accepts the tenth sample even when it is outside
  // the preferred cone. Its test is the dot product with (0, -1, 0).
  for (let attempt = 0; attempt < 10; attempt++) {
    record.velocity.set([f(host.frand() - 0.5), f(host.frand() - 0.5), 0]);
    host.VecNormalize(record.velocity);
    if (f(-record.velocity[1]) > -0.5) break;
  }
  record.velocity[0] = f(record.velocity[0] * state.speed);
  record.velocity[1] = f(record.velocity[1] * state.speed);
}

export const happy = {
  name: 'happy-js',
  apiVersion: 0x20001,
  init(instance) {
    const values = instance.parameters.values,
      state = instance.state;
    state.x = values[0];
    state.y = values[1];
    state.size = f(values[2] / 100);
    state.speed = f(values[3] / 100);
    state.offset = values[4];
    state.fadeInEnd = values[5];
    state.holdEnd = values[6];
    state.fadeOutEnd = values[7];
    state.active = 0;
    /** @type {HappyParticleState[]} */
    const particles = Array.from({ length: instance.count }, () => ({
      age: 0,
      mark: 0,
      mode: 0,
      spin: 0,
      velocity: new Float32Array(3),
    }));
    state.particles = particles;
    for (let index = 0; index < instance.count; index++) reset(instance, index);
  },
  exec(instance) {
    const state = instance.state,
      step = delta(instance),
      suppressRespawn = instance.parameters.values[0] < -9000;
    if (instance.host.rand() % 15 === 0) state.active++;
    state.active = Math.min(state.active, instance.count);
    for (let index = 0; index < state.active; index++) {
      const record = state.particles[index],
        particle = instance.particle(index),
        age = f(record.age);
      if (record.mode === 0) {
        particle.pos.x = f(f(record.velocity[0] * state.offset) + particle.pos.x);
        particle.pos.y = f(f(record.velocity[1] * state.offset) + particle.pos.y);
        record.mode = 1;
      } else if (record.mode <= 3) {
        for (let axis = 0; axis < 3; axis++)
          particle.pos[axis] = f(record.velocity[axis] + particle.pos[axis]);
        particle.rot.z = f(record.spin + particle.rot.z);
        if (record.mode === 1) {
          opacity(particle, instance.host.LinearInt(0, 255, 0, state.fadeInEnd, age));
          if (age > state.fadeInEnd) {
            record.mode = 2;
            record.mark = record.age;
          }
        } else if (record.mode === 2) {
          if (age > state.holdEnd) {
            record.mode = 3;
            record.mark = record.age;
          }
        } else {
          opacity(particle, instance.host.LinearInt(255, 0, f(record.mark), state.fadeOutEnd, age));
          if (age > state.fadeOutEnd) {
            record.mode = 4;
            record.mark = record.age;
            opacity(particle, 0);
          }
        }
      } else if (!suppressRespawn) reset(instance, index);
      record.age = (record.age + step) | 0;
    }
  },
};
