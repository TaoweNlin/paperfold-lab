export type Vec2 = {
  x: number
  y: number
}

export type Vec3 = [number, number, number]

export type FoldKind = 'mountain' | 'valley'

export type FoldTargetMode = 'single' | 'stack'

export type HingeMovingSide = 'faceA' | 'faceB'

export type InteractionTool = 'crease' | 'fold' | 'view' | 'select' | 'move'

export type MoveMode = 'plane' | 'vertical'

export type FoldStatusLevel = 'clear' | 'stack' | 'blocked'

export type FoldStatus = {
  level: FoldStatusLevel
  label: string
  message: string
  score: number
}

export type PaperFace = {
  id: string
  polygon: Vec2[]
  origin: Vec3
  xAxis: Vec3
  zAxis: Vec3
  normal: Vec3
  layerOrder: number
  generation: number
}

export type PaperHinge = {
  id: string
  faceA: string
  faceB: string
  aStart: Vec2
  aEnd: Vec2
  bStart: Vec2
  bEnd: Vec2
  foldId: string
  angle: number
  source: 'fold'
}

export type PaperState = {
  faces: PaperFace[]
  hinges: PaperHinge[]
  nextFaceId: number
  nextHingeId: number
  revision: number
}

export type SelectedTarget = {
  faceId: string
  stackFaceIds: string[]
  mode: FoldTargetMode
  layerCount: number
}

export type FoldOperation = {
  id: string
  label: string
  p1: Vec2
  p2: Vec2
  angle: number
  side: 1 | -1
  kind: FoldKind
  source: 'free' | 'tutorial'
  faceId?: string
  targetMode?: FoldTargetMode
  layerCount?: number
  blocked?: boolean
}

export type DraftFold = Omit<FoldOperation, 'id' | 'label' | 'source'> & {
  operationId?: string
  targetFaceIds?: string[]
  canUseStack?: boolean
  requestedAngle?: number
  safeAngle?: number
  blocked?: boolean
}

export type HingeAdjustmentDraft = {
  hingeId: string
  ownerFoldId: string
  fromAngle: number
  toAngle: number
  movingSide: HingeMovingSide
  requestedAngle?: number
  safeAngle?: number
  movingFaceIds?: string[]
  blocked?: boolean
}

export type HingeAdjustmentOperation = {
  id: string
  label: string
  hingeId: string
  ownerFoldId: string
  fromAngle: number
  toAngle: number
  movingSide: HingeMovingSide
  blocked?: boolean
}

export type PaperPreset = {
  id: string
  name: string
  category: 'regular' | 'special'
  front: string
  back: string
  accent: string
  pattern:
    | 'solid'
    | 'diagonal'
    | 'dots'
    | 'grid'
    | 'fiber'
    | 'duo'
    | 'neonInk'
    | 'holo'
    | 'pearl'
    | 'foil'
    | 'risograph'
    | 'gradient'
    | 'starDust'
    | 'vellum'
  finish?: 'matte' | 'neon' | 'holographic' | 'pearlescent' | 'metallic' | 'translucentLook'
}

export type TutorialTarget = 'topFace' | 'visibleStack'

export type TutorialStep = {
  id: string
  title: string
  hint: string
  p1: Vec2
  p2: Vec2
  angle: number
  kind: FoldKind
  target?: TutorialTarget
}

export type Tutorial = {
  id: string
  name: string
  description: string
  completeName: string
  steps: TutorialStep[]
}

export type FoldResult = {
  state: PaperState
  targetMode: FoldTargetMode
  layerCount: number
  movingFaceIds: string[]
  blocked: boolean
}

export type HingeAdjustmentResult = {
  state: PaperState
  ownerFoldId: string
  movingFaceIds: string[]
  blocked: boolean
}

export type SafeAngleResult = {
  angle: number
  blocked: boolean
}

export const PAPER_SIZE = 2
export const HALF_PAPER = PAPER_SIZE / 2
export const PAPER_THICKNESS = 0.006
export const LAYER_DISPLAY_GAP = 0.005

const EPSILON = 0.00001
const SPLIT_EPSILON = 0.0008
const STACK_PLANE_EPSILON = 0.006
const STACK_DOT_EPSILON = Math.cos((2 * Math.PI) / 180)
const MIN_POLYGON_AREA = 0.0001
const INTERSECTION_MARGIN = 0.006
const CONNECTED_EDGE_EPSILON = 0.012
const MIN_CONNECTED_EDGE_LENGTH = 0.018

export function createId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function clampToPaper(point: Vec2): Vec2 {
  return {
    x: clamp(point.x, -HALF_PAPER, HALF_PAPER),
    y: clamp(point.y, -HALF_PAPER, HALF_PAPER),
  }
}

export function lineLength(p1: Vec2, p2: Vec2) {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y)
}

export function signedDistanceToLine(point: Vec2, p1: Vec2, p2: Vec2) {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const length = Math.hypot(dx, dy)

  if (length < EPSILON) {
    return 0
  }

  return (dx * (point.y - p1.y) - dy * (point.x - p1.x)) / length
}

export function normalizeAngle(angle: number) {
  if (Math.abs(angle) < 1) {
    return 0
  }

  return Math.round(angle)
}

export function foldKindFromAngle(angle: number): FoldKind {
  return angle >= 0 ? 'mountain' : 'valley'
}

function vecAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

function vecSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function vecScale(a: Vec3, scale: number): Vec3 {
  return [a[0] * scale, a[1] * scale, a[2] * scale]
}

function vecDot(a: Vec3, b: Vec3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function vecLength(a: Vec3) {
  return Math.hypot(a[0], a[1], a[2])
}

function vecNormalize(a: Vec3): Vec3 {
  const length = vecLength(a)

  if (length < EPSILON) {
    return [0, 1, 0]
  }

  return [a[0] / length, a[1] / length, a[2] / length]
}

function rotateVecAroundAxis(vec: Vec3, axisDir: Vec3, radians: number): Vec3 {
  const [ux, uy, uz] = axisDir
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const dot = ux * vec[0] + uy * vec[1] + uz * vec[2]

  return [
    vec[0] * cos + (uy * vec[2] - uz * vec[1]) * sin + ux * dot * (1 - cos),
    vec[1] * cos + (uz * vec[0] - ux * vec[2]) * sin + uy * dot * (1 - cos),
    vec[2] * cos + (ux * vec[1] - uy * vec[0]) * sin + uz * dot * (1 - cos),
  ]
}

function rotatePointAroundAxis(point: Vec3, axisPoint: Vec3, axisDir: Vec3, radians: number): Vec3 {
  return vecAdd(axisPoint, rotateVecAroundAxis(vecSub(point, axisPoint), axisDir, radians))
}

function cleanPolygon(points: Vec2[]) {
  const cleaned: Vec2[] = []

  points.forEach((point) => {
    const previous = cleaned[cleaned.length - 1]

    if (!previous || lineLength(previous, point) > 0.0006) {
      cleaned.push(point)
    }
  })

  if (cleaned.length > 2 && lineLength(cleaned[0], cleaned[cleaned.length - 1]) < 0.0006) {
    cleaned.pop()
  }

  return cleaned
}

function polygonArea(points: Vec2[]) {
  let area = 0

  for (let i = 0; i < points.length; i += 1) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    area += current.x * next.y - next.x * current.y
  }

  return Math.abs(area) / 2
}

function signedPolygonArea(points: Vec2[]) {
  let area = 0

  for (let i = 0; i < points.length; i += 1) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    area += current.x * next.y - next.x * current.y
  }

  return area / 2
}

function interpolatePoint(start: Vec2, end: Vec2, t: number): Vec2 {
  return {
    x: start.x + (end.x - start.x) * t,
    y: start.y + (end.y - start.y) * t,
  }
}

function clipSegmentToPolygon(start: Vec2, end: Vec2, polygon: Vec2[]) {
  const orientation = signedPolygonArea(polygon) >= 0 ? 1 : -1
  let minT = 0
  let maxT = 1

  for (let i = 0; i < polygon.length; i += 1) {
    const edgeStart = polygon[i]
    const edgeEnd = polygon[(i + 1) % polygon.length]
    const startDistance = signedDistanceToLine(start, edgeStart, edgeEnd) * orientation
    const endDistance = signedDistanceToLine(end, edgeStart, edgeEnd) * orientation
    const startInside = startDistance >= -SPLIT_EPSILON
    const endInside = endDistance >= -SPLIT_EPSILON

    if (startInside && endInside) {
      continue
    }

    if (!startInside && !endInside) {
      return null
    }

    const denominator = startDistance - endDistance

    if (Math.abs(denominator) < EPSILON) {
      return null
    }

    const t = startDistance / denominator

    if (startInside) {
      maxT = Math.min(maxT, t)
    } else {
      minT = Math.max(minT, t)
    }

    if (maxT - minT < 0.001) {
      return null
    }
  }

  const clippedStart = interpolatePoint(start, end, minT)
  const clippedEnd = interpolatePoint(start, end, maxT)

  if (lineLength(clippedStart, clippedEnd) < MIN_CONNECTED_EDGE_LENGTH * 0.5) {
    return null
  }

  return {
    start: clippedStart,
    end: clippedEnd,
    minT,
    maxT,
  }
}

function polygonCentroid(points: Vec2[]): Vec2 {
  const sum = points.reduce(
    (acc, point) => {
      return {
        x: acc.x + point.x,
        y: acc.y + point.y,
      }
    },
    { x: 0, y: 0 },
  )

  return {
    x: sum.x / Math.max(1, points.length),
    y: sum.y / Math.max(1, points.length),
  }
}

function cloneFace(face: PaperFace): PaperFace {
  return {
    ...face,
    polygon: face.polygon.map((point) => ({ ...point })),
    origin: [...face.origin],
    xAxis: [...face.xAxis],
    zAxis: [...face.zAxis],
    normal: [...face.normal],
  }
}

function cloneHinge(hinge: PaperHinge): PaperHinge {
  return {
    ...hinge,
    aStart: { ...hinge.aStart },
    aEnd: { ...hinge.aEnd },
    bStart: { ...hinge.bStart },
    bEnd: { ...hinge.bEnd },
  }
}

export function clonePaperState(state: PaperState): PaperState {
  return {
    faces: state.faces.map(cloneFace),
    hinges: state.hinges.map(cloneHinge),
    nextFaceId: state.nextFaceId,
    nextHingeId: state.nextHingeId,
    revision: state.revision,
  }
}

export function translatePaperState(state: PaperState, delta: Vec3): PaperState {
  return {
    faces: state.faces.map((face) => ({
      ...cloneFace(face),
      origin: vecAdd(face.origin, delta),
    })),
    hinges: state.hinges.map(cloneHinge),
    nextFaceId: state.nextFaceId,
    nextHingeId: state.nextHingeId,
    revision: state.revision + 1,
  }
}

export function createInitialPaperState(): PaperState {
  return {
    faces: [
      {
        id: 'face-0',
        polygon: [
          { x: -HALF_PAPER, y: -HALF_PAPER },
          { x: HALF_PAPER, y: -HALF_PAPER },
          { x: HALF_PAPER, y: HALF_PAPER },
          { x: -HALF_PAPER, y: HALF_PAPER },
        ],
        origin: [0, 0, 0],
        xAxis: [1, 0, 0],
        zAxis: [0, 0, 1],
        normal: [0, 1, 0],
        layerOrder: 0,
        generation: 0,
      },
    ],
    hinges: [],
    nextFaceId: 1,
    nextHingeId: 0,
    revision: 0,
  }
}

export function faceWorldPoint(face: PaperFace, point: Vec2): Vec3 {
  return vecAdd(face.origin, vecAdd(vecScale(face.xAxis, point.x), vecScale(face.zAxis, point.y)))
}

export function faceWorldPolygon(face: PaperFace) {
  return face.polygon.map((point) => faceWorldPoint(face, point))
}

export function faceCentroidWorld(face: PaperFace) {
  return faceWorldPoint(face, polygonCentroid(face.polygon))
}

export function worldToFacePoint(face: PaperFace, point: Vec3): Vec2 {
  const offset = vecSub(point, face.origin)

  return {
    x: vecDot(offset, face.xAxis),
    y: vecDot(offset, face.zAxis),
  }
}

export function findFace(state: PaperState, faceId: string | undefined) {
  if (!faceId) {
    return null
  }

  return state.faces.find((face) => face.id === faceId) ?? null
}

export function findHinge(state: PaperState, hingeId: string | undefined) {
  if (!hingeId) {
    return null
  }

  return state.hinges.find((hinge) => hinge.id === hingeId) ?? null
}

function clipPolygonWithLine(points: Vec2[], p1: Vec2, p2: Vec2, sign: 1 | -1) {
  const clipped: Vec2[] = []

  for (let i = 0; i < points.length; i += 1) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    const currentDistance = signedDistanceToLine(current, p1, p2) * sign
    const nextDistance = signedDistanceToLine(next, p1, p2) * sign
    const currentInside = currentDistance >= -SPLIT_EPSILON
    const nextInside = nextDistance >= -SPLIT_EPSILON

    if (currentInside) {
      clipped.push(current)
    }

    if (currentInside !== nextInside) {
      const denominator = currentDistance - nextDistance

      if (Math.abs(denominator) > EPSILON) {
        const t = currentDistance / denominator
        clipped.push({
          x: current.x + (next.x - current.x) * t,
          y: current.y + (next.y - current.y) * t,
        })
      }
    }
  }

  return cleanPolygon(clipped)
}

function splitPolygon(points: Vec2[], p1: Vec2, p2: Vec2) {
  const positive = clipPolygonWithLine(points, p1, p2, 1)
  const negative = clipPolygonWithLine(points, p1, p2, -1)

  if (
    positive.length < 3 ||
    negative.length < 3 ||
    polygonArea(positive) < MIN_POLYGON_AREA ||
    polygonArea(negative) < MIN_POLYGON_AREA
  ) {
    return null
  }

  return { positive, negative }
}

export function lineSplitsFace(face: PaperFace, p1: Vec2, p2: Vec2) {
  return splitPolygon(face.polygon, p1, p2) !== null
}

function createChildFace(face: PaperFace, id: string, polygon: Vec2[]): PaperFace {
  return {
    ...cloneFace(face),
    id,
    polygon,
    generation: face.generation + 1,
  }
}

function rotateFace(face: PaperFace, axisPoint: Vec3, axisDir: Vec3, angle: number): PaperFace {
  const radians = (-angle * Math.PI) / 180
  const origin = rotatePointAroundAxis(face.origin, axisPoint, axisDir, radians)
  const xAxis = vecNormalize(rotateVecAroundAxis(face.xAxis, axisDir, radians))
  const zAxis = vecNormalize(rotateVecAroundAxis(face.zAxis, axisDir, radians))
  const normal = vecNormalize(vecCross(zAxis, xAxis))

  return {
    ...face,
    origin,
    xAxis,
    zAxis,
    normal,
  }
}

function lineIntersectionOnSegment(start: Vec2, end: Vec2, lineStart: Vec2, lineEnd: Vec2) {
  const edge = { x: end.x - start.x, y: end.y - start.y }
  const line = { x: lineEnd.x - lineStart.x, y: lineEnd.y - lineStart.y }
  const denominator = line.x * edge.y - line.y * edge.x

  if (Math.abs(denominator) < EPSILON) {
    return null
  }

  const startDelta = { x: start.x - lineStart.x, y: start.y - lineStart.y }
  const t = (startDelta.x * edge.y - startDelta.y * edge.x) / denominator
  const u = (startDelta.x * line.y - startDelta.y * line.x) / denominator

  if (u < -SPLIT_EPSILON || u > 1 + SPLIT_EPSILON) {
    return null
  }

  return {
    point: {
      x: lineStart.x + line.x * t,
      y: lineStart.y + line.y * t,
    },
    t,
  }
}

export function extendLineToPolygon(start: Vec2, end: Vec2, polygon: Vec2[]) {
  if (lineLength(start, end) < 0.0001) {
    return null
  }

  const hits: { point: Vec2; t: number }[] = []

  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i]
    const next = polygon[(i + 1) % polygon.length]
    const hit = lineIntersectionOnSegment(current, next, start, end)

    if (hit && !hits.some((item) => lineLength(item.point, hit.point) < 0.002)) {
      hits.push(hit)
    }
  }

  if (hits.length < 2) {
    return null
  }

  hits.sort((a, b) => a.t - b.t)

  return [hits[0].point, hits[hits.length - 1].point] as [Vec2, Vec2]
}

export function extendLineToPaper(start: Vec2, end: Vec2): [Vec2, Vec2] {
  return (
    extendLineToPolygon(start, end, createInitialPaperState().faces[0].polygon) ?? [
      clampToPaper(start),
      clampToPaper(end),
    ]
  )
}

export function extendDragToPaper(start: Vec2, end: Vec2): [Vec2, Vec2] {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const farStart = { x: start.x - dx * 20, y: start.y - dy * 20 }
  const farEnd = { x: start.x + dx * 20, y: start.y + dy * 20 }

  return extendLineToPaper(farStart, farEnd)
}

function projectFaceToBasis(face: PaperFace, origin: Vec3, axisU: Vec3, axisV: Vec3) {
  return faceWorldPolygon(face).map((point) => {
    const offset = vecSub(point, origin)

    return {
      x: vecDot(offset, axisU),
      y: vecDot(offset, axisV),
    }
  })
}

function projectionRange(points: Vec2[], axis: Vec2) {
  let min = Infinity
  let max = -Infinity

  points.forEach((point) => {
    const projected = point.x * axis.x + point.y * axis.y
    min = Math.min(min, projected)
    max = Math.max(max, projected)
  })

  return { min, max }
}

function polygonsOverlap(projectedA: Vec2[], projectedB: Vec2[]) {
  const polygons = [projectedA, projectedB]

  for (const polygon of polygons) {
    for (let i = 0; i < polygon.length; i += 1) {
      const current = polygon[i]
      const next = polygon[(i + 1) % polygon.length]
      const edge = { x: next.x - current.x, y: next.y - current.y }
      const axisLength = Math.hypot(edge.x, edge.y)

      if (axisLength < EPSILON) {
        continue
      }

      const axis = { x: -edge.y / axisLength, y: edge.x / axisLength }
      const rangeA = projectionRange(projectedA, axis)
      const rangeB = projectionRange(projectedB, axis)

      if (rangeA.max < rangeB.min + 0.004 || rangeB.max < rangeA.min + 0.004) {
        return false
      }
    }
  }

  return true
}

export function getLayerStack(state: PaperState, faceId: string) {
  const selected = findFace(state, faceId)

  if (!selected) {
    return []
  }

  const origin = faceWorldPoint(selected, selected.polygon[0])
  const axisU = selected.xAxis
  const axisV = selected.zAxis
  const selectedProjection = projectFaceToBasis(selected, origin, axisU, axisV)
  const stack = state.faces.filter((face) => {
    const normalDot = Math.abs(vecDot(face.normal, selected.normal))
    const planeDistance = Math.abs(vecDot(vecSub(faceCentroidWorld(face), origin), selected.normal))

    if (normalDot < STACK_DOT_EPSILON || planeDistance > STACK_PLANE_EPSILON) {
      return false
    }

    const projection = projectFaceToBasis(face, origin, axisU, axisV)

    return polygonsOverlap(selectedProjection, projection)
  })

  return stack.sort((a, b) => b.layerOrder - a.layerOrder).map((face) => face.id)
}

export function createSelectedTarget(
  state: PaperState,
  faceId: string | undefined,
  preferredMode: FoldTargetMode = 'stack',
): SelectedTarget | null {
  const face = findFace(state, faceId)

  if (!face) {
    return null
  }

  const stackFaceIds = getLayerStack(state, face.id)
  const canUseStack = stackFaceIds.length > 1
  const mode = canUseStack && preferredMode === 'stack' ? 'stack' : 'single'

  return {
    faceId: face.id,
    stackFaceIds,
    mode,
    layerCount: mode === 'stack' ? stackFaceIds.length : 1,
  }
}

function creaseForFace(selectedFace: PaperFace, targetFace: PaperFace, p1: Vec2, p2: Vec2) {
  const worldP1 = faceWorldPoint(selectedFace, p1)
  const worldP2 = faceWorldPoint(selectedFace, p2)

  return [worldToFacePoint(targetFace, worldP1), worldToFacePoint(targetFace, worldP2)] as [Vec2, Vec2]
}

function resolveFoldTarget(state: PaperState, draft: DraftFold) {
  const selectedFace = findFace(state, draft.faceId) ?? state.faces[0]
  const requestedMode = draft.targetMode ?? 'single'
  const stackFaceIds = getLayerStack(state, selectedFace.id)
  let faceIds = [selectedFace.id]
  let targetMode: FoldTargetMode = 'single'

  if (requestedMode === 'stack' && stackFaceIds.length > 1) {
    const splittableStackFaceIds = stackFaceIds.filter((faceId) => {
      const face = findFace(state, faceId)

      if (!face) {
        return false
      }

      const [p1, p2] = creaseForFace(selectedFace, face, draft.p1, draft.p2)

      return lineSplitsFace(face, p1, p2)
    })

    if (splittableStackFaceIds.includes(selectedFace.id) && splittableStackFaceIds.length > 1) {
      faceIds = splittableStackFaceIds
      targetMode = 'stack'
    }
  }

  return {
    selectedFace,
    faceIds,
    targetMode,
    layerCount: faceIds.length,
  }
}

function pointInsideFaceStrict(point: Vec3, face: PaperFace) {
  const local = worldToFacePoint(face, point)
  const points = face.polygon
  let minDistance = Infinity

  for (let i = 0; i < points.length; i += 1) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    const edgeLength = lineLength(current, next)

    if (edgeLength < EPSILON) {
      continue
    }

    const signedDistance =
      ((next.x - current.x) * (local.y - current.y) -
        (next.y - current.y) * (local.x - current.x)) /
      edgeLength

    minDistance = Math.min(minDistance, Math.abs(signedDistance))

    if (signedDistance < -INTERSECTION_MARGIN) {
      return false
    }
  }

  return minDistance > INTERSECTION_MARGIN
}

function segmentHitsFaceStrict(start: Vec3, end: Vec3, face: PaperFace) {
  const direction = vecSub(end, start)
  const denominator = vecDot(face.normal, direction)

  if (Math.abs(denominator) < EPSILON) {
    return false
  }

  const t = vecDot(face.normal, vecSub(faceWorldPoint(face, face.polygon[0]), start)) / denominator

  if (t <= INTERSECTION_MARGIN || t >= 1 - INTERSECTION_MARGIN) {
    return false
  }

  const hit = vecAdd(start, vecScale(direction, t))

  return pointInsideFaceStrict(hit, face)
}

function facesAreCoplanarOrStacked(a: PaperFace, b: PaperFace) {
  const normalDot = Math.abs(vecDot(a.normal, b.normal))
  const distance = Math.abs(vecDot(vecSub(faceCentroidWorld(b), faceWorldPoint(a, a.polygon[0])), a.normal))

  return normalDot > STACK_DOT_EPSILON && distance < STACK_PLANE_EPSILON
}

function facesHaveProjectedAreaOverlap(a: PaperFace, b: PaperFace) {
  if (!facesAreCoplanarOrStacked(a, b)) {
    return false
  }

  const origin = faceWorldPoint(a, a.polygon[0])
  const projectedA = projectFaceToBasis(a, origin, a.xAxis, a.zAxis)
  const projectedB = projectFaceToBasis(b, origin, a.xAxis, a.zAxis)

  return polygonsOverlap(projectedA, projectedB)
}

function facesAreSingleLayerContinuation(a: PaperFace, b: PaperFace) {
  const normalDot = vecDot(a.normal, b.normal)
  const distance = Math.abs(vecDot(vecSub(faceCentroidWorld(b), faceWorldPoint(a, a.polygon[0])), a.normal))

  return (
    normalDot > STACK_DOT_EPSILON &&
    distance < STACK_PLANE_EPSILON &&
    facesShareBoundary(a, b) &&
    !facesHaveProjectedAreaOverlap(a, b)
  )
}

function segmentSharedLength(aStart: Vec3, aEnd: Vec3, bStart: Vec3, bEnd: Vec3) {
  const aVector = vecSub(aEnd, aStart)
  const bVector = vecSub(bEnd, bStart)
  const aLength = vecLength(aVector)
  const bLength = vecLength(bVector)

  if (aLength < EPSILON || bLength < EPSILON) {
    return 0
  }

  const aDirection = vecScale(aVector, 1 / aLength)
  const bDirection = vecScale(bVector, 1 / bLength)

  if (vecLength(vecCross(aDirection, bDirection)) > CONNECTED_EDGE_EPSILON) {
    return 0
  }

  const bStartDistance = vecLength(vecCross(vecSub(bStart, aStart), aDirection))
  const bEndDistance = vecLength(vecCross(vecSub(bEnd, aStart), aDirection))

  if (bStartDistance > CONNECTED_EDGE_EPSILON || bEndDistance > CONNECTED_EDGE_EPSILON) {
    return 0
  }

  const bStartProjection = vecDot(vecSub(bStart, aStart), aDirection)
  const bEndProjection = vecDot(vecSub(bEnd, aStart), aDirection)
  const overlapStart = Math.max(0, Math.min(bStartProjection, bEndProjection))
  const overlapEnd = Math.min(aLength, Math.max(bStartProjection, bEndProjection))

  return Math.max(0, overlapEnd - overlapStart)
}

function facesShareBoundary(a: PaperFace, b: PaperFace) {
  const aPoints = faceWorldPolygon(a)
  const bPoints = faceWorldPolygon(b)

  for (let aIndex = 0; aIndex < aPoints.length; aIndex += 1) {
    const aStart = aPoints[aIndex]
    const aEnd = aPoints[(aIndex + 1) % aPoints.length]

    for (let bIndex = 0; bIndex < bPoints.length; bIndex += 1) {
      const bStart = bPoints[bIndex]
      const bEnd = bPoints[(bIndex + 1) % bPoints.length]

      if (segmentSharedLength(aStart, aEnd, bStart, bEnd) >= MIN_CONNECTED_EDGE_LENGTH) {
        return true
      }
    }
  }

  return false
}

function facesCanJoinSplitTarget(face: PaperFace, targetFace: PaperFace, targetMode: FoldTargetMode) {
  if (targetMode === 'single') {
    return facesAreSingleLayerContinuation(face, targetFace)
  }

  return facesAreCoplanarOrStacked(face, targetFace) && facesShareBoundary(face, targetFace)
}

function collectConnectedSplitTargets(
  state: PaperState,
  seedFaceIds: string[],
  selectedFace: PaperFace,
  draft: DraftFold,
  targetMode: FoldTargetMode,
) {
  const targetIds = new Set(seedFaceIds)
  let changed = true

  while (changed) {
    changed = false

    for (const face of state.faces) {
      if (targetIds.has(face.id)) {
        continue
      }

      const [p1, p2] = creaseForFace(selectedFace, face, draft.p1, draft.p2)

      if (!lineSplitsFace(face, p1, p2)) {
        continue
      }

      const isConnectedToTarget = state.faces.some((targetFace) => {
        return targetIds.has(targetFace.id) && facesCanJoinSplitTarget(face, targetFace, targetMode)
      })

      if (isConnectedToTarget) {
        targetIds.add(face.id)
        changed = true
      }
    }
  }

  return targetIds
}

type SplitRecord = {
  parentId: string
  positive: PaperFace
  negative: PaperFace
  creaseStart: Vec2
  creaseEnd: Vec2
  hingeId: string
  foldId: string
  angle: number
}

function hingeSideForFace(hinge: PaperHinge, faceId: string) {
  if (hinge.faceA === faceId) {
    return {
      start: hinge.aStart,
      end: hinge.aEnd,
    }
  }

  if (hinge.faceB === faceId) {
    return {
      start: hinge.bStart,
      end: hinge.bEnd,
    }
  }

  return null
}

export function hingeWorldSegment(state: PaperState, hinge: PaperHinge) {
  const face = findFace(state, hinge.faceA) ?? findFace(state, hinge.faceB)

  if (!face) {
    return null
  }

  const side = hingeSideForFace(hinge, face.id)

  if (!side || lineLength(side.start, side.end) < 0.001) {
    return null
  }

  return [faceWorldPoint(face, side.start), faceWorldPoint(face, side.end)] as [Vec3, Vec3]
}

function hingeSideOptions(hinge: PaperHinge, faceId: string, splitRecords: Map<string, SplitRecord>) {
  const side = hingeSideForFace(hinge, faceId)

  if (!side) {
    return []
  }

  const split = splitRecords.get(faceId)

  if (!split) {
    return [
      {
        faceId,
        minT: 0,
        maxT: 1,
      },
    ]
  }

  return [split.positive, split.negative].flatMap((child) => {
    const clipped = clipSegmentToPolygon(side.start, side.end, child.polygon)

    if (!clipped) {
      return []
    }

    return [
      {
        faceId: child.id,
        minT: clipped.minT,
        maxT: clipped.maxT,
      },
    ]
  })
}

function remapHingesForSplits(hinges: PaperHinge[], splitRecords: Map<string, SplitRecord>) {
  const remapped: PaperHinge[] = []

  hinges.forEach((hinge) => {
    const aSide = hingeSideForFace(hinge, hinge.faceA)
    const bSide = hingeSideForFace(hinge, hinge.faceB)

    if (!aSide || !bSide) {
      return
    }

    const aOptions = hingeSideOptions(hinge, hinge.faceA, splitRecords)
    const bOptions = hingeSideOptions(hinge, hinge.faceB, splitRecords)
    const segmentStart = remapped.length

    aOptions.forEach((aOption) => {
      bOptions.forEach((bOption) => {
        const minT = Math.max(aOption.minT, bOption.minT)
        const maxT = Math.min(aOption.maxT, bOption.maxT)

        if (maxT - minT < 0.001) {
          return
        }

        remapped.push({
          ...cloneHinge(hinge),
          id: hinge.id,
          faceA: aOption.faceId,
          faceB: bOption.faceId,
          aStart: interpolatePoint(aSide.start, aSide.end, minT),
          aEnd: interpolatePoint(aSide.start, aSide.end, maxT),
          bStart: interpolatePoint(bSide.start, bSide.end, minT),
          bEnd: interpolatePoint(bSide.start, bSide.end, maxT),
        })
      })
    })

    const segmentCount = remapped.length - segmentStart

    if (segmentCount > 1) {
      for (let index = 0; index < segmentCount; index += 1) {
        remapped[segmentStart + index].id = `${hinge.id}.${index + 1}`
      }
    }
  })

  return remapped
}

function createFoldHinges(splitRecords: SplitRecord[]) {
  return splitRecords.map((split) => ({
    id: split.hingeId,
    faceA: split.positive.id,
    faceB: split.negative.id,
    aStart: { ...split.creaseStart },
    aEnd: { ...split.creaseEnd },
    bStart: { ...split.creaseStart },
    bEnd: { ...split.creaseEnd },
    foldId: split.foldId,
    angle: split.angle,
    source: 'fold' as const,
  }))
}

function hingeMidpointWorld(hinge: PaperHinge, facesById: Map<string, PaperFace>) {
  const face = facesById.get(hinge.faceA) ?? facesById.get(hinge.faceB)

  if (!face) {
    return null
  }

  const side = hingeSideForFace(hinge, face.id)

  if (!side) {
    return null
  }

  return faceWorldPoint(face, interpolatePoint(side.start, side.end, 0.5))
}

function hingeCanJoinMovingSide(
  hinge: PaperHinge,
  facesById: Map<string, PaperFace>,
  selectedFace: PaperFace,
  draft: DraftFold,
) {
  const midpoint = hingeMidpointWorld(hinge, facesById)

  if (!midpoint) {
    return false
  }

  const local = worldToFacePoint(selectedFace, midpoint)

  return signedDistanceToLine(local, draft.p1, draft.p2) * draft.side >= -CONNECTED_EDGE_EPSILON
}

function collectHingedRigidComponent(
  faces: PaperFace[],
  hinges: PaperHinge[],
  seedMovingFaces: PaperFace[],
  selectedFace: PaperFace,
  draft: DraftFold,
  targetMode: FoldTargetMode,
  excludedHingeIds: Set<string>,
) {
  const facesById = new Map(faces.map((face) => [face.id, face]))
  const movingIds = new Set(seedMovingFaces.map((face) => face.id))
  let changed = true

  while (changed) {
    changed = false

    for (const hinge of hinges) {
      if (excludedHingeIds.has(hinge.id)) {
        continue
      }

      const faceAIsMoving = movingIds.has(hinge.faceA)
      const faceBIsMoving = movingIds.has(hinge.faceB)

      if (faceAIsMoving === faceBIsMoving) {
        continue
      }

      const candidateId = faceAIsMoving ? hinge.faceB : hinge.faceA
      const movingFaceId = faceAIsMoving ? hinge.faceA : hinge.faceB
      const movingFace = facesById.get(movingFaceId)
      const candidateFace = facesById.get(candidateId)

      if (!movingFace || !candidateFace || !hingeCanJoinMovingSide(hinge, facesById, selectedFace, draft)) {
        continue
      }

      if (targetMode === 'single' && facesHaveProjectedAreaOverlap(movingFace, candidateFace)) {
        continue
      }

      movingIds.add(candidateId)
      changed = true
    }
  }

  return movingIds
}

function collectHingeAdjustmentComponent(
  faces: PaperFace[],
  hinges: PaperHinge[],
  seedFaceId: string,
  excludedFoldId: string,
) {
  const faceIds = new Set(faces.map((face) => face.id))
  const movingIds = new Set<string>()

  if (!faceIds.has(seedFaceId)) {
    return movingIds
  }

  movingIds.add(seedFaceId)

  let changed = true

  while (changed) {
    changed = false

    for (const hinge of hinges) {
      if (hinge.foldId === excludedFoldId) {
        continue
      }

      const faceAIsMoving = movingIds.has(hinge.faceA)
      const faceBIsMoving = movingIds.has(hinge.faceB)

      if (faceAIsMoving === faceBIsMoving) {
        continue
      }

      const candidateId = faceAIsMoving ? hinge.faceB : hinge.faceA

      if (!faceIds.has(candidateId)) {
        continue
      }

      movingIds.add(candidateId)
      changed = true
    }
  }

  return movingIds
}

function facesIntersect(a: PaperFace, b: PaperFace) {
  if (facesAreCoplanarOrStacked(a, b)) {
    return false
  }

  const polygonA = faceWorldPolygon(a)
  const polygonB = faceWorldPolygon(b)

  for (let i = 0; i < polygonA.length; i += 1) {
    if (segmentHitsFaceStrict(polygonA[i], polygonA[(i + 1) % polygonA.length], b)) {
      return true
    }
  }

  for (let i = 0; i < polygonB.length; i += 1) {
    if (segmentHitsFaceStrict(polygonB[i], polygonB[(i + 1) % polygonB.length], a)) {
      return true
    }
  }

  return false
}

function hasSelfIntersection(state: PaperState, movingFaceIds: string[]) {
  const movingSet = new Set(movingFaceIds)
  const movingFaces = state.faces.filter((face) => movingSet.has(face.id))
  const staticFaces = state.faces.filter((face) => !movingSet.has(face.id))

  for (const movingFace of movingFaces) {
    for (const staticFace of staticFaces) {
      if (facesIntersect(movingFace, staticFace)) {
        return true
      }
    }
  }

  return false
}

export function applyFoldToState(state: PaperState, draft: DraftFold): FoldResult {
  const target = resolveFoldTarget(state, draft)
  const selectedFace = target.selectedFace
  const targetSet = collectConnectedSplitTargets(state, target.faceIds, selectedFace, draft, target.targetMode)
  const axisStart = faceWorldPoint(selectedFace, draft.p1)
  const axisEnd = faceWorldPoint(selectedFace, draft.p2)
  const axisDir = vecNormalize(vecSub(axisEnd, axisStart))
  const nextFaces: PaperFace[] = []
  const movingCandidates: PaperFace[] = []
  const splitRecords: SplitRecord[] = []
  const splitRecordMap = new Map<string, SplitRecord>()
  let nextFaceId = state.nextFaceId
  let nextHingeId = state.nextHingeId

  state.faces.forEach((face) => {
    if (!targetSet.has(face.id)) {
      nextFaces.push(cloneFace(face))
      return
    }

    const [p1, p2] = creaseForFace(selectedFace, face, draft.p1, draft.p2)
    const split = splitPolygon(face.polygon, p1, p2)

    if (!split) {
      nextFaces.push(cloneFace(face))
      return
    }

    const creaseSegment = extendLineToPolygon(p1, p2, face.polygon) ?? [p1, p2]
    const children = [
      createChildFace(face, `face-${nextFaceId}`, split.positive),
      createChildFace(face, `face-${nextFaceId + 1}`, split.negative),
    ]
    const splitRecord = {
      parentId: face.id,
      positive: children[0],
      negative: children[1],
      creaseStart: creaseSegment[0],
      creaseEnd: creaseSegment[1],
      hingeId: `hinge-${nextHingeId}`,
      foldId: draft.operationId ?? `draft-${state.revision + 1}-${nextHingeId}`,
      angle: normalizeAngle(draft.angle),
    }

    nextFaceId += 2
    nextHingeId += 1
    splitRecords.push(splitRecord)
    splitRecordMap.set(face.id, splitRecord)

    children.forEach((child) => {
      const childCentroid = faceWorldPoint(child, polygonCentroid(child.polygon))
      const selectedLocal = worldToFacePoint(selectedFace, childCentroid)
      const shouldMove = signedDistanceToLine(selectedLocal, draft.p1, draft.p2) * draft.side > 0

      if (shouldMove) {
        movingCandidates.push(child)
      } else {
        nextFaces.push(child)
      }
    })
  })

  const facesBeforeRotation = [...nextFaces, ...movingCandidates]
  const foldHinges = createFoldHinges(splitRecords)
  const excludedHingeIds = new Set(foldHinges.map((hinge) => hinge.id))
  const hingesBeforeRotation = [...remapHingesForSplits(state.hinges, splitRecordMap), ...foldHinges]
  const movingIdSet = collectHingedRigidComponent(
    facesBeforeRotation,
    hingesBeforeRotation,
    movingCandidates,
    selectedFace,
    draft,
    target.targetMode,
    excludedHingeIds,
  )
  const staticFaces = facesBeforeRotation.filter((face) => !movingIdSet.has(face.id))
  const connectedMovingCandidates = facesBeforeRotation.filter((face) => movingIdSet.has(face.id))
  const staticMaxLayer = staticFaces.reduce((max, face) => Math.max(max, face.layerOrder), 0)
  const movingRanks = [...connectedMovingCandidates]
    .sort((a, b) => a.layerOrder - b.layerOrder)
    .map((face) => face.id)
  const movingFaceIds: string[] = []
  const rotatedFaces = connectedMovingCandidates.map((face) => {
    const rotated = rotateFace(face, axisStart, axisDir, draft.angle)
    const rank = Math.max(0, movingRanks.indexOf(face.id))

    rotated.layerOrder = staticMaxLayer + 1 + rank
    movingFaceIds.push(rotated.id)

    return rotated
  })

  const nextState = {
    faces: [...staticFaces, ...rotatedFaces].sort((a, b) => a.layerOrder - b.layerOrder),
    hinges: hingesBeforeRotation,
    nextFaceId,
    nextHingeId,
    revision: state.revision + 1,
  }

  return {
    state: nextState,
    targetMode: target.targetMode,
    layerCount: target.layerCount,
    movingFaceIds,
    blocked: hasSelfIntersection(nextState, movingFaceIds),
  }
}

export function applyHingeAdjustmentToState(
  state: PaperState,
  draft: HingeAdjustmentDraft,
): HingeAdjustmentResult {
  const hinge = findHinge(state, draft.hingeId)

  if (!hinge) {
    return {
      state,
      ownerFoldId: draft.ownerFoldId,
      movingFaceIds: [],
      blocked: false,
    }
  }

  const segment = hingeWorldSegment(state, hinge)
  const seedFaceId = draft.movingSide === 'faceA' ? hinge.faceA : hinge.faceB

  if (!segment || vecLength(vecSub(segment[1], segment[0])) < 0.0001) {
    return {
      state,
      ownerFoldId: hinge.foldId,
      movingFaceIds: [],
      blocked: false,
    }
  }

  const movingIdSet = collectHingeAdjustmentComponent(state.faces, state.hinges, seedFaceId, hinge.foldId)
  const staticFaces = state.faces.filter((face) => !movingIdSet.has(face.id)).map(cloneFace)
  const movingFaces = state.faces.filter((face) => movingIdSet.has(face.id))
  const axisStart = segment[0]
  const axisDir = vecNormalize(vecSub(segment[1], segment[0]))
  const deltaAngle = normalizeAngle(draft.toAngle) - normalizeAngle(draft.fromAngle)
  const staticMaxLayer = staticFaces.reduce((max, face) => Math.max(max, face.layerOrder), 0)
  const movingRanks = [...movingFaces].sort((a, b) => a.layerOrder - b.layerOrder).map((face) => face.id)
  const movingFaceIds: string[] = []
  const rotatedFaces = movingFaces.map((face) => {
    const rotated = Math.abs(deltaAngle) < 0.001 ? cloneFace(face) : rotateFace(face, axisStart, axisDir, deltaAngle)
    const rank = Math.max(0, movingRanks.indexOf(face.id))

    rotated.layerOrder = staticMaxLayer + 1 + rank
    movingFaceIds.push(rotated.id)

    return rotated
  })
  const nextAngle = normalizeAngle(draft.toAngle)
  const nextState = {
    faces: [...staticFaces, ...rotatedFaces].sort((a, b) => a.layerOrder - b.layerOrder),
    hinges: state.hinges.map((item) => ({
      ...cloneHinge(item),
      angle: item.foldId === hinge.foldId ? nextAngle : item.angle,
    })),
    nextFaceId: state.nextFaceId,
    nextHingeId: state.nextHingeId,
    revision: state.revision + 1,
  }

  return {
    state: nextState,
    ownerFoldId: hinge.foldId,
    movingFaceIds,
    blocked: hasSelfIntersection(nextState, movingFaceIds),
  }
}

export function resolveSafeFoldAngle(state: PaperState, draft: DraftFold, requestedAngle: number): SafeAngleResult {
  const requestedDraft = {
    ...draft,
    angle: requestedAngle,
  }
  const requestedResult = applyFoldToState(state, requestedDraft)

  if (!requestedResult.blocked) {
    return {
      angle: normalizeAngle(requestedAngle),
      blocked: false,
    }
  }

  let safeAngle = 0
  let blockedAngle = requestedAngle
  const steps = Math.max(8, Math.ceil(Math.abs(requestedAngle) / 4))

  for (let i = 1; i <= steps; i += 1) {
    const angle = (requestedAngle * i) / steps
    const result = applyFoldToState(state, {
      ...draft,
      angle,
    })

    if (result.blocked) {
      blockedAngle = angle
      break
    }

    safeAngle = angle
  }

  for (let i = 0; i < 6; i += 1) {
    const midpoint = (safeAngle + blockedAngle) / 2
    const result = applyFoldToState(state, {
      ...draft,
      angle: midpoint,
    })

    if (result.blocked) {
      blockedAngle = midpoint
    } else {
      safeAngle = midpoint
    }
  }

  return {
    angle: normalizeAngle(safeAngle),
    blocked: true,
  }
}

export function resolveSafeHingeAdjustmentAngle(
  state: PaperState,
  draft: HingeAdjustmentDraft,
  requestedAngle: number,
): SafeAngleResult {
  const requestedDraft = {
    ...draft,
    toAngle: requestedAngle,
  }
  const requestedResult = applyHingeAdjustmentToState(state, requestedDraft)

  if (!requestedResult.blocked) {
    return {
      angle: normalizeAngle(requestedAngle),
      blocked: false,
    }
  }

  const fromAngle = draft.fromAngle
  const angleSpan = requestedAngle - fromAngle
  let safeAngle = fromAngle
  let blockedAngle = requestedAngle
  const steps = Math.max(8, Math.ceil(Math.abs(angleSpan) / 4))

  for (let i = 1; i <= steps; i += 1) {
    const angle = fromAngle + (angleSpan * i) / steps
    const result = applyHingeAdjustmentToState(state, {
      ...draft,
      toAngle: angle,
    })

    if (result.blocked) {
      blockedAngle = angle
      break
    }

    safeAngle = angle
  }

  for (let i = 0; i < 6; i += 1) {
    const midpoint = (safeAngle + blockedAngle) / 2
    const result = applyHingeAdjustmentToState(state, {
      ...draft,
      toAngle: midpoint,
    })

    if (result.blocked) {
      blockedAngle = midpoint
    } else {
      safeAngle = midpoint
    }
  }

  return {
    angle: normalizeAngle(safeAngle),
    blocked: true,
  }
}

export function previewFoldState(state: PaperState, draft: DraftFold | null) {
  if (!draft || Math.abs(draft.angle) < 0.5 || lineLength(draft.p1, draft.p2) < 0.01) {
    return state
  }

  return applyFoldToState(state, draft).state
}

export function previewHingeAdjustmentState(state: PaperState, draft: HingeAdjustmentDraft | null) {
  if (!draft || Math.abs(draft.toAngle - draft.fromAngle) < 0.5) {
    return state
  }

  return applyHingeAdjustmentToState(state, draft).state
}

export function describeFoldStatus(state: PaperState, draft: DraftFold | null): FoldStatus {
  if (draft?.blocked) {
    return {
      level: 'blocked',
      label: '已阻止穿插',
      message: '这里会穿插，已停在最大可折角度。',
      score: 3,
    }
  }

  if ((draft?.layerCount ?? 1) > 1 || (draft?.targetMode === 'stack' && draft.canUseStack)) {
    return {
      level: 'stack',
      label: '层组折叠',
      message: `当前将折叠 ${draft?.layerCount ?? 2} 层，共面重叠会作为纸叠处理。`,
      score: 1,
    }
  }

  const stackedFaces = state.faces.some((face) => getLayerStack(state, face.id).length > 1)

  return {
    level: 'clear',
    label: stackedFaces ? '可折' : '可折',
    message: stackedFaces ? '已识别纸叠；选中重叠区域可以整叠折。' : '当前状态稳定，可以继续折。',
    score: 0,
  }
}

export function describeFold(fold: FoldOperation) {
  const angle = Math.abs(Math.round(fold.angle))
  const kind = fold.kind === 'mountain' ? '山折' : '谷折'
  const layerText = fold.layerCount && fold.layerCount > 1 ? ` · ${fold.layerCount} 层` : ''

  if (angle === 0) {
    return `压线${layerText}`
  }

  return `${kind} ${angle}°${layerText}`
}
