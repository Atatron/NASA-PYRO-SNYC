// Where everything on these pages comes from.
const DOCS = 'https://github.com/Atatron/NASA-PYRO-SNYC/blob/main/docs/'
interface Source { what: string; from: string; links: [string, string][] }

const SOURCES: Source[] = [
  { what: 'Fire detections', from: 'NASA FIRMS. MODIS Collection 6.1 and VIIRS 375 m, standard and near-real-time processing', links: [['FIRMS', 'https://firms.modaps.eosdis.nasa.gov/'], ['MODIS guide', 'https://www.earthdata.nasa.gov/sites/default/files/imported/MODIS_C6_Fire_User_Guide_B.pdf'], ['VIIRS guide', 'https://www.earthdata.nasa.gov/s3fs-public/2025-06/VIIRS_C2_AF-375m_User_Guide_1.2.pdf']] },
  { what: 'How fires are found', from: 'Giglio, Schroeder and Justice 2016 for MODIS; Schroeder, Oliva, Giglio and Csiszar 2014 for VIIRS', links: [['MODIS paper', 'https://doi.org/10.1016/j.rse.2016.02.054'], ['VIIRS paper', 'https://doi.org/10.1016/j.rse.2013.12.008']] },
  { what: 'Times of the passes', from: 'NASA Common Metadata Repository: the granules MOD14, MYD14, VNP14IMG, VJ114IMG and VJ214IMG', links: [['CMR', 'https://cmr.earthdata.nasa.gov/search/site/docs/search/api.html']] },
  { what: 'Picture of a day', from: 'NASA Global Imagery Browse Services: corrected reflectance of MODIS and VIIRS', links: [['GIBS', 'https://nasa-gibs.github.io/gibs-api-docs/']] },
  { what: 'Base map and city lights', from: 'NASA Blue Marble with shaded relief, and Black Marble 2016, through GIBS', links: [['Blue Marble', 'https://science.nasa.gov/earth/earth-observatory/collections/blue-marble/'], ['Black Marble', 'https://science.nasa.gov/svs/black-marble-2016/']] },
  { what: 'Models of Terra, Aqua and Suomi NPP', from: 'NASA 3D Resources', links: [['Models', 'https://github.com/nasa/NASA-3D-Resources']] },
  { what: 'Stars', from: 'Yale Bright Star Catalogue, 5th edition', links: [['Catalogue', 'http://tdc-www.harvard.edu/catalogs/bsc5.html']] },
  { what: 'El Niño and the dipole', from: 'NOAA Climate Prediction Center, Oceanic Niño Index; NOAA Physical Sciences Laboratory, Dipole Mode Index (preliminary)', links: [['ONI', 'https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt'], ['DMI', 'https://psl.noaa.gov/data/timeseries/month/data/dmi.had.long.data']] },
  { what: 'Boundaries', from: 'Badan Informasi Geospasial for the provinces, Natural Earth for the outline', links: [['Natural Earth', 'https://www.naturalearthdata.com/']] },
  { what: 'How the test is built', from: 'Tashman 2000 on tests outside the sample; Hyndman and Koehler 2006 on measures of error; Künsch 1989 on the bootstrap in blocks', links: [['Tashman', 'https://doi.org/10.1016/S0169-2070(00)00065-0'], ['Hyndman', 'https://doi.org/10.1016/j.ijforecast.2006.03.001'], ['Künsch', 'https://doi.org/10.1214/aos/1176347265']] },
  { what: 'Full documents', from: 'Every formula, setting and test of this project, in its repository', links: [['Methods', `${DOCS}METHODOLOGY.md`], ['Shared scale', `${DOCS}MULTISENSOR_FUSION.md`], ['Validation', `${DOCS}HARMONIZATION_VALIDATION.md`], ['Data fields', `${DOCS}DATA_DICTIONARY.md`]] },
]

export function Sources() {
  return (
    <dl data-testid="sources">
      {SOURCES.map((s, i) => (
        <div key={s.what} className={`grid gap-x-8 gap-y-1 py-3.5 text-sm md:grid-cols-[14rem_minmax(0,1fr)_auto] ${i ? 'border-t border-line' : ''}`}>
          <dt className="font-bold">{s.what}</dt>
          <dd className="max-w-[64ch] leading-relaxed text-muted">{s.from}</dd>
          <dd className="flex flex-wrap gap-x-5 gap-y-1 max-md:min-h-11 max-md:items-center md:justify-end">{s.links.map(([name, url]) => <a key={url} className="link max-md:py-2" href={url} target="_blank" rel="noreferrer">{name}</a>)}</dd>
        </div>
      ))}
    </dl>
  )
}
