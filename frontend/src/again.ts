// When a file of the program does not arrive, the page opens itself again. index.html holds `openAgain`, because the first file can be the one that is missing.
declare global { interface Window { openAgain?: (file?: string) => boolean } }

/** The address of the file that did not arrive, '' when the browser does not name it, null when the error is of another kind. */
export function missingFile(e: unknown): string | null {
  const text = e instanceof Error ? e.message : String(e)
  if (!/dynamically imported module|importing a module script failed|unable to preload css/i.test(text)) return null
  return text.match(/(?:https?:\/)?\/\S+?\.(?:js|css)/)?.[0] ?? ''
}
