import { beforeEach, describe, expect, it } from 'vitest'
import type { Lens, Pose } from './camera'
import { Controls, type ControlHost } from './controls'

class Pad extends EventTarget {
  getBoundingClientRect() { return { left: 0, top: 0 } }
  setPointerCapture() { /* not needed here */ }
}
const start: Pose = { lon: 114, lat: -2, dist: 0.5, bearing: 0, pitch: 0 }
const lens: Lens = { width: 1000, height: 700, fov: 35, offset: [0, 0] }
let pad: Pad, host: ControlHost & { clicks: [number, number][] }, c: Controls

const fire = (type: string, x: number, y: number, more: object = {}) => {
  const e = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more })
  pad.dispatchEvent(e)
  return e
}
const settle = () => { for (let i = 0; i < 400 && c.advance(16); i++); }

beforeEach(() => {
  pad = new Pad()
  host = { pose: { ...start }, lens, calm: true, clicks: [], moved() { /* counted by pose */ }, click(x, y) { this.clicks.push([x, y]) }, hover() { /* not tested */ } }
  c = new Controls(pad as unknown as HTMLElement, host)
})

describe('controls', () => {
  it('drags the ground with the pointer', () => {
    fire('pointerdown', 500, 350)
    fire('pointermove', 600, 350)
    fire('pointerup', 600, 350)
    expect(host.pose.lon).toBeLessThan(start.lon - 0.5)
    expect(host.pose.lat).toBeCloseTo(start.lat, 1)
    expect(host.clicks).toHaveLength(0)
  })
  it('reports a click only when the pointer stayed', () => {
    fire('pointerdown', 500, 350)
    fire('pointermove', 502, 351)
    fire('pointerup', 502, 351)
    expect(host.clicks).toEqual([[502, 351]])
    expect(host.pose).toEqual(start)
  })
  it('turns and tilts with the right button', () => {
    fire('pointerdown', 500, 350, { button: 2 })
    fire('pointermove', 550, 300)
    fire('pointerup', 550, 300)
    expect(host.pose.bearing).toBeGreaterThan(5)
    expect(host.pose.pitch).toBeGreaterThan(5)
  })
  it('zooms with the wheel towards the pointer and keeps the page still', () => {
    const e = fire('wheel', 700, 350, { deltaY: -200, deltaX: 0, deltaMode: 0 })
    settle()
    expect(e.defaultPrevented).toBe(true)
    expect(host.pose.dist).toBeLessThan(start.dist)
    expect(host.pose.lon).toBeGreaterThan(start.lon)
  })
  it('works from the keyboard', () => {
    fire('keydown', 0, 0, { key: 'ArrowRight' })
    expect(host.pose.lon).toBeGreaterThan(start.lon)
    fire('keydown', 0, 0, { key: '+' })
    settle()
    expect(host.pose.dist).toBeLessThan(start.dist)
    fire('keydown', 0, 0, { key: 'ArrowUp', shiftKey: true })
    expect(host.pose.pitch).toBe(6)
    fire('keydown', 0, 0, { key: 'n' })
    expect([host.pose.pitch, host.pose.bearing]).toEqual([0, 0])
    fire('keydown', 0, 0, { key: 'Enter' })
    expect(host.clicks).toEqual([[500, 350]])
    expect(fire('keydown', 0, 0, { key: 'Tab' }).defaultPrevented).toBe(false)
  })
  it('zooms with two fingers', () => {
    fire('pointerdown', 400, 350, { pointerId: 1, pointerType: 'touch' })
    fire('pointerdown', 600, 350, { pointerId: 2, pointerType: 'touch' })
    fire('pointermove', 700, 350, { pointerId: 2, pointerType: 'touch' })
    fire('pointerup', 700, 350, { pointerId: 2, pointerType: 'touch' })
    fire('pointerup', 400, 350, { pointerId: 1, pointerType: 'touch' })
    expect(host.pose.dist).toBeLessThan(start.dist)
    expect(host.clicks).toHaveLength(0)
  })
  it('does nothing while disabled or after dispose', () => {
    c.enabled = false
    fire('pointerdown', 500, 350)
    fire('pointermove', 600, 350)
    fire('keydown', 0, 0, { key: 'ArrowRight' })
    c.enabled = true
    c.dispose()
    fire('wheel', 700, 350, { deltaY: -200, deltaX: 0, deltaMode: 0 })
    settle()
    expect(host.pose).toEqual(start)
  })
})
