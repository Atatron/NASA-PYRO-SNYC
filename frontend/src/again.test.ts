import { describe, expect, it } from 'vitest'
import { missingFile } from './again'

describe('missingFile', () => {
  it('knows the words of Chrome, Firefox, Safari and Vite for a file that did not arrive', () => {
    const at = 'https://pyrosync.test/assets/CalendarPage-B1.js'
    expect(missingFile(new TypeError(`Failed to fetch dynamically imported module: ${at}`))).toBe(at)
    expect(missingFile(new TypeError(`error loading dynamically imported module: ${at}`))).toBe(at)
    expect(missingFile(new TypeError('Importing a module script failed.'))).toBe('')
    expect(missingFile(new Error('Unable to preload CSS for /assets/index-1.css'))).toBe('/assets/index-1.css')
  })
  it('leaves other errors alone', () => {
    expect(missingFile(new TypeError("Cannot read properties of undefined (reading 'js')"))).toBeNull()
    expect(missingFile('plain words')).toBeNull()
  })
})
