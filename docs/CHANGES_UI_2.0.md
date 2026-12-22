# PyroSync interface 2.0

23 December 2026. A new interface, and a server that stays within the memory of its host. The FIRMS records, the counting rules and the
harmonized index are the same as in 1.7. The version before this one is kept in the branch `backup/ui-1.7`.

## The pages

| Page | What is new |
|---|---|
| Opening | A view of the Earth at sunrise on 7 October 2026 with every detection of that day. Scrolling tells how five satellites saw the same fires. |
| Globe | A 3D Earth with NASA's picture of the day, the detections, and the passes of the five satellites. The day can be played. Works with mouse, touch and keyboard. |
| Flat map | Place names and areas of your own: rectangle, outline, circle or a GeoJSON file. Also shown when the browser cannot draw in 3D. |
| Calendar | All days since November 2000 in one picture, by day or by week, then month by month. |
| Insights | This season against all others, critical weeks, unusual days, cells that burn again, all provinces, the oceans, and a one-page briefing in English or Indonesian. |
| Harmonization | The test of the harmonized index, each satellite by itself, and the single records. |
| Methods | One day worked out step by step, the limits of the numbers, sources, downloads and imports. |

Headlines state the finding for the chosen area and day and change with them. Every page works in a light and a dark theme, on a phone and on paper.
Text on plain and coloured areas has at least the contrast that WCAG AA asks for: 4.5 to 1, large text 3 to 1. On touch screens buttons and links that stand alone are at least 42 pixels high; points in a chart are smaller.

## Speed and stability

* Pages open from ready-made files (`frontend/public/record`) and do not wait for the server. The server answers questions about
  areas of your own, changed filters, single records and downloads.
* Counting runs in memory instead of in the database, one large question at a time. In 1.7 a comparison over all of Indonesia
  ended the online server for lack of memory.
* Large downloads are streamed. 1.7 collected them first, and the host refuses such answers above 4.5 MB.
* Pictures travel on a connection of their own, and a download that receives nothing for three seconds is asked again. On the line used
  for testing, pictures could freeze the one connection of the browser; four of eight first visits then waited over 20 seconds for the
  detections. Now a frozen download costs the page about three seconds.
* When a file of the page does not arrive, for example in the seconds in which a new version goes live, the page opens itself again. A page
  that still fails says so, and the others keep working.
* An area that you draw or open is kept in your browser. When the server has slept since, or another copy of it answers, the page sends the
  area again, also for a download. 1.7 asked you to draw it again.
* On 23 December 2026 the online copy answered all 41 questions of a check that covers the charts, tables and downloads, 29 of them
  within 10 s with four questions at once. The ZIP with all single records of 2015 (15 MB) took 33 s.

## Corrections

* A satellite that sends nothing is shown as "no record". In the section for the last ten days, 1.7 counted it as zero detections.
* An error in the Indonesia-wide model is reported as an error. It used to turn into "insufficient data" for the area.
* If the archive cannot be downloaded, the server says so. It used to switch to a smaller database with other numbers.

## Limits

* The harmonized index passes this project's own rules for Indonesia as a whole and for South Papua. The other 39 areas are marked
  as experimental. No agency has reviewed the rules.
* A detection is a warm pixel seen by a satellite. It is not a count of fires, and nothing here is a forecast or a warning.
* Tried in Chrome on Windows, with phone-sized windows. Not tried on real phones or on weak graphics cards.
* `frontend/e2e/run.mjs` still expects the pages of 1.7.
