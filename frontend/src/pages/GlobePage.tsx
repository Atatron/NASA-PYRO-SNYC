// The globe with either the opening or the controls on top of it. Both share one stage, so the way in is a camera flight.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Region } from '../api'
import { clickGround, keepMinute, pointAt, spellPose } from '../globe/actions'
import { Hud } from '../globe/hud/Hud'
import { sceneOf, useScene, type Scene } from '../globe/scene'
import { StageHost, useStage } from '../globe/StageHost'
import { useGlobe } from '../globe/store'
import type { Stage, StageHooks } from '../stage/engine'
import { LOOK } from '../stage/look'
import { useApp } from '../state'
import { STORY_SCENE } from '../story/director'
import { showPoster } from '../story/poster'
import { Story } from '../story/Story'
import { useView } from '../workspace'

const exploring = () => { const s = useApp.getState(); return s.page === 'explore' && s.surface === 'globe' }

function makeHooks(stage: { current: Stage | null }, whole: () => void): StageHooks {
  const put = useGlobe.getState().set
  return {
    whole,
    settled: (pose) => { put({ reach: pose.dist }); if (exploring()) useApp.getState().set({ camera: spellPose(pose) }) },
    minute: (minute, playing) => { const was = useGlobe.getState().playing; put({ minute, playing }); if (was && !playing && exploring()) keepMinute(minute) },
    hover: (hit, x, y, ground) => { stage.current?.controls.cursor(pointAt(hit, x, y, ground) || 'grab') },
    click: (hit, ground) => { if (exploring()) clickGround(stage.current, hit, ground) },
    imagery: ({ wanted, ready, missing }) => { const i = useGlobe.getState().imagery; if (i.wanted !== wanted || i.ready !== ready || i.missing !== missing) put({ imagery: { wanted, ready, missing } }) },
  }
}

export default function GlobePage({ active, regions }: { active: boolean; regions: Region[] }) {
  const stage = useRef<Stage | null>(null), [whole, setWhole] = useState(false), done = useCallback(() => setWhole(true), []), hooks = useMemo(() => makeHooks(stage, done), [done])
  const story = useApp((s) => s.page === 'story'), veiled = story && !whole
  useEffect(() => {
    if (veiled || !story) { showPoster(veiled); return }
    const t = window.setTimeout(() => showPoster(false), 800) // behind the globe while that fades in
    return () => window.clearTimeout(t)
  }, [veiled, story])
  return (
    <div className="dark bg-bg text-ink" data-testid="globe-page">
      <StageHost hooks={hooks} veiled={veiled} onFail={(why) => useView.getState().set({ noGlobe: why })}>
        <Content active={active} regions={regions} stageRef={stage} />
      </StageHost>
    </div>
  )
}

function Content({ active, regions, stageRef }: { active: boolean; regions: Region[]; stageRef: { current: Stage | null } }) {
  const stage = useStage(), app = useApp(), story = app.page === 'story', [told, setTold] = useState<Scene>(STORY_SCENE), kept = useRef<Scene>(STORY_SCENE)
  stageRef.current = stage
  const live = story ? told : sceneOf(app)
  if (active) kept.current = live // hidden behind another page: hold still instead of loading days nobody sees
  useArrival(stage, active && !story)
  useScene(stage, active ? live : kept.current, { active, fly: active && !story, packed: story })
  return story ? <Story stage={stage} onScene={setTold} /> : active ? <Hud stage={stage} regions={regions} /> : null
}

/** From the opening or another page into the instrument: the stage gets back its own look and clock. The camera follows in `useScene`. */
function useArrival(stage: Stage | null, here: boolean) {
  useEffect(() => {
    if (!stage || !here) return
    stage.shot = null
    stage.look = { ...LOOK }
    stage.controls.enabled = true
    stage.setMinute(useApp.getState().minute, false)
    window.scrollTo(0, 0)
    return () => { if (stage.isPlaying) stage.setMinute(stage.time, false) } // nobody watches the day run behind another page
  }, [stage, here])
}
