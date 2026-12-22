// The globe with either the opening or the controls on top of it. Both share one stage, so the way in is a camera flight.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Region } from '../api'
import { clickGlobe, keepMinute, spellPose } from '../globe/actions'
import { cellAt, shown } from '../globe/columns'
import { Hud } from '../globe/hud/Hud'
import { flyToBox, poseFrom, useScene, type Scene } from '../globe/scene'
import { StageHost, useStage } from '../globe/StageHost'
import { useGlobe } from '../globe/store'
import { LOOK, type Stage, type StageHooks } from '../stage/engine'
import { useApp, type AppState } from '../state'
import { STORY_SCENE } from '../story/director'
import { Story } from '../story/Story'
import { useView } from '../workspace'

const exploring = () => useApp.getState().page === 'explore'

function makeHooks(stage: { current: Stage | null }): StageHooks {
  const put = useGlobe.getState().set
  return {
    settled: (pose) => { put({ reach: pose.dist }); if (exploring()) useApp.getState().set({ camera: spellPose(pose) }) },
    minute: (minute, playing) => { const was = useGlobe.getState().playing; put({ minute, playing }); if (was && !playing && exploring()) keepMinute(minute) },
    hover: (hit, x, y, ground) => {
      const s = useApp.getState(), cell = exploring() && s.mapLayer !== 'points' && ground ? cellAt(ground) : undefined, old = useGlobe.getState().hover
      if (!hit && !cell) { if (old) put({ hover: null }) } else put({ hover: { x, y, hit, cell: cell ? { cell: cell.cell, size: shown.size } : null } })
      const c = stage.current?.controls
      if (c) c.cursor(s.analyzeMode === 'click' ? 'crosshair' : hit || cell ? 'pointer' : 'grab')
    },
    click: (hit, ground) => { if (exploring()) clickGlobe(stage.current, hit, ground) },
    imagery: ({ wanted, ready, missing }) => { const i = useGlobe.getState().imagery; if (i.wanted !== wanted || i.ready !== ready || i.missing !== missing) put({ imagery: { wanted, ready, missing } }) },
  }
}

const sceneOf = (s: AppState): Scene => ({ date: s.date, mode: s.frameMode, aoi: s.aoi, layer: s.mapLayer, series: s.series, picture: s.picture, light: s.light, colourBy: s.colourBy,
  filter: { platforms: s.platforms, modisMinConf: s.modisMinConf, viirsConf: s.viirsConf, types: s.types, daynight: s.daynight } })

export default function GlobePage({ active, regions }: { active: boolean; regions: Region[] }) {
  const stage = useRef<Stage | null>(null), hooks = useMemo(() => makeHooks(stage), [])
  return (
    <div className="dark bg-bg text-ink" data-testid="globe-page">
      <StageHost hooks={hooks} onFail={(why) => useView.getState().set({ noGlobe: why })}>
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
  useScene(stage, active ? live : kept.current, { fly: active && !story, packed: story })
  useArrival(stage, story)
  const goal = useGlobe((s) => s.goal)
  useEffect(() => { if (stage && active && !story && goal) { stage.flyTo(goal); useGlobe.getState().set({ goal: null }) } }, [stage, active, story, goal])
  return story ? <Story stage={stage} onScene={setTold} /> : <Hud stage={stage} regions={regions} />
}

/** From the opening into the instrument: the stage gets back its own look, clock and camera, and flies there. */
function useArrival(stage: Stage | null, story: boolean) {
  const from = useRef(story)
  useEffect(() => {
    if (!stage || story) { from.current = story; return }
    const came = from.current
    from.current = false
    stage.shot = null
    stage.look = { ...LOOK }
    stage.controls.enabled = true
    stage.setMinute(useApp.getState().minute, false)
    if (!came) return
    window.scrollTo(0, 0)
    const pose = poseFrom(useApp.getState().camera), shape = useGlobe.getState().shape
    if (pose) stage.flyTo(pose)
    else if (shape?.id === useApp.getState().aoi) flyToBox(stage, shape.bbox)
  }, [stage, story])
}
