// Icons drawn for this product on a 20 px grid, with the square ends of its lettering. The five workspaces show their
// subject: the strip of the globe that a satellite sees, the record as days, this season above the usual one,
// a MODIS pixel beside a VIIRS pixel, and a sum.
import type { ReactNode } from 'react'

const FULL = { fill: 'currentColor', stroke: 'none' }

const SHAPES = {
  globe: <><circle cx="10" cy="10" r="7.5" /><path d="M5.6 4 9 17.4M10.9 2.6l3.5 13.5" /><path d="M8.8 8.4h2.6V11H8.8z" {...FULL} /></>,
  days: <><path d="M2.5 3h4v4h-4zM8 3h4v4H8zM2.5 8.5h4v4h-4zM13.5 14h4v3.5h-4zM8 14h4v3.5H8z" {...FULL} opacity=".45" /><path d="M13.5 3h4v4h-4zM8 8.5h4v4H8zM13.5 8.5h4v4h-4zM2.5 14h4v3.5h-4z" {...FULL} /></>,
  season: <><path d="M2 16.5h16" /><path d="M2.5 14.5C7.5 14.5 7.5 3.5 11 3.5s3 11 6.5 11" /><path d="M2.5 14.5c5 0 6-3.5 8.5-3.5" opacity=".5" /></>,
  pixels: <><path d="M2.75 2.75h10.5v10.5H2.75z" /><path d="M13.25 13.25h4v4h-4z" {...FULL} /></>,
  sum: <path d="M15.5 6V3.5H4.5L10.5 10l-6 6.5h11V14" />,
  filter: <path d="M2.5 5h15M5.5 10h9M8 15h4" />,
  download: <path d="M10 2.5v10M5.75 8.5 10 12.75l4.25-4.25M3 17h14" />,
  link: <path d="m7.75 12.25 4.5-4.5M9 5.75l2-2a3.7 3.7 0 0 1 5.25 5.25l-2 2M11 14.25l-2 2A3.7 3.7 0 0 1 3.75 11l2-2" />,
  file: <path d="M4.5 2.5h7l4 4v11h-11zM11.5 2.5v4h4" />,
  sun: <><circle cx="10" cy="10" r="3.25" /><path d="M10 1.5V4m0 12v2.5M1.5 10H4m12 0h2.5M4 4l1.75 1.75m8.5 8.5L16 16M4 16l1.75-1.75m8.5-8.5L16 4" /></>,
  moon: <path d="M16.75 12.25A7.25 7.25 0 1 1 7.75 3.25a6 6 0 0 0 9 9z" />,
  down: <path d="m5 7.5 5 5 5-5" />,
  prev: <path d="m12.5 5-5 5 5 5" />,
  next: <path d="m7.5 5 5 5-5 5" />,
  close: <path d="m4.5 4.5 11 11m0-11-11 11" />,
  circle: <><circle cx="10" cy="10" r="7.25" /><path d="M10 10h7.25" /><path d="M8.75 8.75h2.5v2.5h-2.5z" {...FULL} /></>,
  outline: <><path d="M4 6.5 11.5 3.5 16.5 10l-4 6.5H6z" /><path d="M2.75 5.25h2.5v2.5h-2.5zM10.25 2.25h2.5v2.5h-2.5zM15.25 8.75h2.5v2.5h-2.5zM11.25 15.25h2.5v2.5h-2.5zM4.75 15.25h2.5v2.5h-2.5z" {...FULL} /></>,
  table: <path d="M2.75 3.75h14.5v12.5H2.75zM2.75 8h14.5M2.75 12.1h14.5M8 3.75v12.5" />,
  map: <><path d="M2.75 3.75h14.5v12.5H2.75z" /><path d="M2.75 12.5c3.5.5 3-4.5 6.75-4.25S13 6.5 17.25 6" /></>,
  full: <path d="M2.75 7V2.75H7m6 0h4.25V7m0 6v4.25H13m-6 0H2.75V13" />,
  flag: <path d="M5 18V3h10.5l-3 3.5 3 3.5H5" />,
  play: <path d="M5.5 3v14L17 10z" {...FULL} />,
  pause: <path d="M5 3.5h3.5v13H5zM11.5 3.5H15v13h-3.5z" {...FULL} />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof SHAPES

export function Icon({ name, className = 'h-4 w-4' }: { name: IconName; className?: string }) {
  return <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={`shrink-0 ${className}`}>{SHAPES[name]}</svg>
}
