// The still first picture of the opening, part of index.html: there before the program, and behind the globe until that is drawn.
export function showPoster(on: boolean): void {
  const el = document.getElementById('poster')
  if (el) el.hidden = !on
}
