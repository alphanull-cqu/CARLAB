import assert from 'node:assert/strict'
import { Simulation, idle, dt } from '../src/sim'
import { measure, action, type Output } from '../src/python'
import { devices, instructions, criteria } from '../src/programs'

assert.equal(devices.length, 9)
assert.equal(instructions.length, devices.length)
assert.equal(criteria.length, devices.length)
for (const [stage, allowed] of devices.entries()) {
  const sim = new Simulation(stage)
  const initial = { ...sim.p }
  for (let i = 0; i < 1 / dt; ++i) sim.step(idle())
  assert.equal(sim.p.x, initial.x)
  assert.equal(sim.p.z, initial.z)
  assert.equal(sim.success, false)
  assert.ok(Math.abs(sim.time - 1) < 1e-8)
  const sample = measure(sim, allowed, ['KeyW'], true, 20, [])
  const fields = ['frame', 'time', 'speed', 'steering', 'focused', 'cameras']
  for (const k of ['keys', 'ultra', 'radar', 'dynamics', 'odom'])
    if (allowed.includes(k)) fields.push(k)
  assert.deepEqual(Object.keys(sample).sort(), fields.sort())
}
const keyboard = new Simulation(0)
assert.deepEqual(measure(keyboard, devices[0], ['KeyW'], false, 0, []).keys, [])
assert.deepEqual(measure(keyboard, devices[0], ['KeyW'], true, 0, []).keys, ['KeyW'])
assert.notDeepEqual(new Simulation(1, 1).p, new Simulation(1, 2).p)

const command = (drive: Output['drive']) => action({ drive } as Output)
assert.deepEqual(command(null), idle())
assert.throws(() => command([NaN, 0, false, false, []]), /指令超出范围/)
assert.throws(() => command([0, Math.PI, false, false, []]), /指令超出范围/)
assert.deepEqual(command([0, 0, true, false, []]), { ...idle(), brake: true })
console.log('9 项任务的静止状态、输入权限、键盘焦点、起点与指令范围检查通过。')
