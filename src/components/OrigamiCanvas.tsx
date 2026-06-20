import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type {
  DraftFold,
  FoldTargetMode,
  HingeAdjustmentDraft,
  InteractionTool,
  MoveMode,
  PaperFace,
  PaperPreset,
  PaperState,
  SelectedTarget,
  TutorialStep,
  Vec2,
  Vec3,
} from '../model/origami'
import {
  createSelectedTarget,
  extendLineToPolygon,
  faceWorldPolygon,
  faceWorldPoint,
  findFace,
  foldKindFromAngle,
  getLayerStack,
  hingeWorldSegment,
  LAYER_DISPLAY_GAP,
  lineLength,
  PAPER_THICKNESS,
  previewFoldState,
  previewHingeAdjustmentState,
  signedDistanceToLine,
  worldToFacePoint,
} from '../model/origami'

type OrigamiCanvasProps = {
  paper: PaperPreset
  paperState: PaperState
  draftFold: DraftFold | null
  hingeAdjustmentDraft: HingeAdjustmentDraft | null
  tutorialTarget: TutorialStep | null
  activeTool: InteractionTool
  creaseMode: 'free' | 'node'
  moveMode: MoveMode
  selectedTarget: SelectedTarget | null
  selectedHingeId: string | null
  hingeAdjustmentMovingFaceIds: string[]
  foldTargetMode: FoldTargetMode
  viewResetKey: number
  onDraftFold: (draft: DraftFold | null) => void
  onMovePaper: (delta: Vec3) => void
  onSelectTarget: (target: SelectedTarget | null) => void
  onSelectHinge: (hingeId: string | null) => void
  onStatus: (status: string) => void
  onToolChange: (tool: InteractionTool) => void
}

type CanvasRuntime = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  controls: OrbitControls
  raycaster: THREE.Raycaster
  pointer: THREE.Vector2
  paperLayer: THREE.Group
  overlayLayer: THREE.Group
  grid: THREE.GridHelper
  animationId: number
}

type DragStart =
  | {
      kind: 'crease'
      faceId: string
      point: Vec2
      snapped: boolean
    }
  | {
      kind: 'move'
      mode: MoveMode
      point: THREE.Vector3
      clientY: number
    }

const VERTICAL_DRAG_SCALE = 0.006
const MIN_PAPER_HEIGHT = 0
const MAX_PAPER_HEIGHT = 2.4
const SNAP_SCREEN_RADIUS = 18
const SNAP_GUIDE_RADIUS = 12
const SNAP_MERGE_DISTANCE = 0.018
const WORK_MAT_WIDTH = 5.7
const WORK_MAT_HEIGHT = 4.8
const WORK_MAT_Y = -0.047

type SnapCandidate = {
  point: Vec2
  kind: 'corner' | 'midpoint' | 'intersection' | 'center'
}

type SnapGuide = {
  start: Vec2
  end: Vec2
}

function makePaperTexture(paper: PaperPreset) {
  const canvas = document.createElement('canvas')
  const size = 512
  const ctx = canvas.getContext('2d')
  let seed = paper.id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 17)

  function random() {
    seed = (seed * 1664525 + 1013904223) % 4294967296

    return seed / 4294967296
  }

  canvas.width = size
  canvas.height = size

  if (!ctx) {
    return null
  }

  ctx.fillStyle = paper.front
  ctx.fillRect(0, 0, size, size)

  const image = ctx.getImageData(0, 0, size, size)

  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - 0.5) * 10
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + grain))
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + grain))
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + grain))
  }

  ctx.putImageData(image, 0, 0)

  if (paper.pattern === 'duo') {
    ctx.fillStyle = paper.back
    ctx.globalAlpha = 0.38
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(size, 0)
    ctx.lineTo(0, size)
    ctx.closePath()
    ctx.fill()
  }

  if (paper.pattern === 'diagonal') {
    ctx.strokeStyle = paper.back
    ctx.globalAlpha = 0.2
    ctx.lineWidth = 7

    for (let i = -size; i < size * 2; i += 56) {
      ctx.beginPath()
      ctx.moveTo(i, size)
      ctx.lineTo(i + size, 0)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'dots') {
    ctx.fillStyle = paper.back
    ctx.globalAlpha = 0.34

    for (let y = 34; y < size; y += 64) {
      for (let x = 34; x < size; x += 64) {
        ctx.beginPath()
        ctx.arc(x, y, 7, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  if (paper.pattern === 'grid') {
    ctx.strokeStyle = paper.back
    ctx.globalAlpha = 0.24
    ctx.lineWidth = 2

    for (let line = 0; line <= size; line += 48) {
      ctx.beginPath()
      ctx.moveTo(line, 0)
      ctx.lineTo(line, size)
      ctx.moveTo(0, line)
      ctx.lineTo(size, line)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'fiber') {
    ctx.strokeStyle = paper.back
    ctx.globalAlpha = 0.14
    ctx.lineWidth = 2

    for (let i = 0; i < 120; i += 1) {
      const x = random() * size
      const y = random() * size
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + random() * 38 - 19, y + random() * 16 - 8)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'neonInk') {
    const glow = ctx.createRadialGradient(size * 0.24, size * 0.22, 0, size * 0.24, size * 0.22, size * 0.58)
    glow.addColorStop(0, `${paper.accent}7a`)
    glow.addColorStop(1, `${paper.accent}00`)
    ctx.fillStyle = glow
    ctx.globalAlpha = 0.62
    ctx.fillRect(0, 0, size, size)
    ctx.globalAlpha = 0.74
    ctx.strokeStyle = paper.accent
    ctx.lineWidth = 5

    for (let i = -size; i < size * 2; i += 78) {
      ctx.beginPath()
      ctx.moveTo(i, size + 16)
      ctx.lineTo(i + size * 0.85, -16)
      ctx.stroke()
    }

    ctx.globalAlpha = 0.28
    ctx.strokeStyle = paper.back
    ctx.lineWidth = 1.5

    for (let i = -size; i < size * 2; i += 39) {
      ctx.beginPath()
      ctx.moveTo(i, size)
      ctx.lineTo(i + size * 0.72, 0)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'holo') {
    const holo = ctx.createLinearGradient(0, 0, size, size)
    holo.addColorStop(0, '#dff8ff')
    holo.addColorStop(0.2, '#f2ddff')
    holo.addColorStop(0.44, '#fff6c8')
    holo.addColorStop(0.68, '#d8ffe8')
    holo.addColorStop(1, '#e8e8ff')
    ctx.globalAlpha = 0.72
    ctx.fillStyle = holo
    ctx.fillRect(0, 0, size, size)
    ctx.globalAlpha = 0.18
    ctx.strokeStyle = paper.accent
    ctx.lineWidth = 3

    for (let i = -size; i < size * 2; i += 42) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + size, size)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'pearl') {
    const pearl = ctx.createRadialGradient(size * 0.22, size * 0.18, 0, size * 0.44, size * 0.46, size * 0.86)
    pearl.addColorStop(0, 'rgba(255,255,255,0.82)')
    pearl.addColorStop(0.38, `${paper.front}cc`)
    pearl.addColorStop(1, `${paper.accent}40`)
    ctx.globalAlpha = 0.62
    ctx.fillStyle = pearl
    ctx.fillRect(0, 0, size, size)
  }

  if (paper.pattern === 'foil') {
    ctx.globalAlpha = 0.34
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 7

    for (let i = -size; i < size * 2; i += 38) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + size * 0.65, size)
      ctx.stroke()
    }

    ctx.globalAlpha = 0.22
    ctx.strokeStyle = paper.accent
    ctx.lineWidth = 2

    for (let line = 30; line < size; line += 54) {
      ctx.beginPath()
      ctx.moveTo(line, 0)
      ctx.lineTo(line + 18, size)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'risograph') {
    ctx.fillStyle = paper.accent
    ctx.globalAlpha = 0.24

    for (let y = 26; y < size; y += 46) {
      for (let x = 26; x < size; x += 46) {
        ctx.beginPath()
        ctx.arc(x + random() * 5 - 2.5, y + random() * 5 - 2.5, 8 + random() * 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  if (paper.pattern === 'gradient') {
    const gradient = ctx.createLinearGradient(0, size, size, 0)
    gradient.addColorStop(0, paper.front)
    gradient.addColorStop(0.5, paper.accent)
    gradient.addColorStop(1, paper.back)
    ctx.globalAlpha = 0.72
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }

  if (paper.pattern === 'starDust') {
    ctx.fillStyle = paper.accent
    ctx.globalAlpha = 0.72

    for (let i = 0; i < 120; i += 1) {
      const x = random() * size
      const y = random() * size
      const radius = 0.8 + random() * 2.2
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.globalAlpha = 0.24
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1

    for (let i = 0; i < 28; i += 1) {
      const x = random() * size
      const y = random() * size
      ctx.beginPath()
      ctx.moveTo(x - 7, y)
      ctx.lineTo(x + 7, y)
      ctx.moveTo(x, y - 7)
      ctx.lineTo(x, y + 7)
      ctx.stroke()
    }
  }

  if (paper.pattern === 'vellum') {
    ctx.globalAlpha = 0.2
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 4

    for (let i = 0; i < 150; i += 1) {
      const x = random() * size
      const y = random() * size
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + random() * 56 - 28, y + random() * 20 - 10)
      ctx.stroke()
    }
  }

  ctx.globalAlpha = 0.13
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1

  for (let i = 0; i < 190; i += 1) {
    const x = random() * size
    const y = random() * size
    const length = 10 + random() * 34
    const drift = random() * 10 - 5
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + length, y + drift)
    ctx.stroke()
  }

  ctx.globalAlpha = 0.08
  ctx.strokeStyle = '#2f3a42'

  for (let i = 0; i < 120; i += 1) {
    const x = random() * size
    const y = random() * size
    const length = 8 + random() * 26
    const drift = random() * 8 - 4
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + length, y + drift)
    ctx.stroke()
  }

  const edgeShade = ctx.createLinearGradient(0, 0, size, size)
  edgeShade.addColorStop(0, 'rgba(255,255,255,0.16)')
  edgeShade.addColorStop(0.5, 'rgba(255,255,255,0)')
  edgeShade.addColorStop(1, 'rgba(30,40,48,0.08)')
  ctx.fillStyle = edgeShade
  ctx.globalAlpha = 1
  ctx.fillRect(0, 0, size, size)

  ctx.globalAlpha = 1

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping

  return texture
}

function makeWorkbenchTexture() {
  const canvas = document.createElement('canvas')
  const size = 768
  const ctx = canvas.getContext('2d')
  let seed = 113742

  function random() {
    seed = (seed * 1664525 + 1013904223) % 4294967296

    return seed / 4294967296
  }

  canvas.width = size
  canvas.height = size

  if (!ctx) {
    return null
  }

  ctx.fillStyle = '#e1e1e1'
  ctx.fillRect(0, 0, size, size)

  const image = ctx.getImageData(0, 0, size, size)

  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - 0.5) * 2.4
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + grain))
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + grain))
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + grain))
  }

  ctx.putImageData(image, 0, 0)

  ctx.lineCap = 'round'

  for (let i = 0; i < 88; i += 1) {
    const x = random() * size
    const y = random() * size
    const length = 14 + random() * 84
    const drift = (random() - 0.5) * 14
    const alpha = 0.008 + random() * 0.012

    ctx.strokeStyle = random() > 0.5 ? `rgba(92, 92, 92, ${alpha})` : `rgba(255, 255, 255, ${alpha + 0.015})`
    ctx.lineWidth = 0.45 + random() * 0.9
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + length, y + drift)
    ctx.stroke()
  }

  for (let i = 0; i < 18; i += 1) {
    const x = random() * size
    const y = random() * size
    const radiusX = 8 + random() * 38
    const radiusY = 3 + random() * 16

    ctx.fillStyle = random() > 0.45 ? 'rgba(100, 100, 100, 0.008)' : 'rgba(255, 255, 255, 0.012)'
    ctx.beginPath()
    ctx.ellipse(x, y, radiusX, radiusY, random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.strokeStyle = 'rgba(96, 96, 96, 0.012)'
  ctx.lineWidth = 1

  for (let i = 0; i < 7; i += 1) {
    const y = random() * size
    const x = -60 + random() * 120
    const length = size * (0.45 + random() * 0.5)

    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.bezierCurveTo(x + length * 0.25, y + random() * 10 - 5, x + length * 0.7, y + random() * 8 - 4, x + length, y)
    ctx.stroke()
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.012)'
  ctx.fillRect(0, 0, size, size)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(3.2, 2.8)
  texture.anisotropy = 6

  return texture
}

function createRoundedRectGeometry(width: number, height: number, radius: number) {
  const halfWidth = width / 2
  const halfHeight = height / 2
  const shape = new THREE.Shape()

  shape.moveTo(-halfWidth + radius, -halfHeight)
  shape.lineTo(halfWidth - radius, -halfHeight)
  shape.quadraticCurveTo(halfWidth, -halfHeight, halfWidth, -halfHeight + radius)
  shape.lineTo(halfWidth, halfHeight - radius)
  shape.quadraticCurveTo(halfWidth, halfHeight, halfWidth - radius, halfHeight)
  shape.lineTo(-halfWidth + radius, halfHeight)
  shape.quadraticCurveTo(-halfWidth, halfHeight, -halfWidth, halfHeight - radius)
  shape.lineTo(-halfWidth, -halfHeight + radius)
  shape.quadraticCurveTo(-halfWidth, -halfHeight, -halfWidth + radius, -halfHeight)

  const geometry = new THREE.ShapeGeometry(shape, 10)
  geometry.rotateX(-Math.PI / 2)

  return geometry
}

function createRoundedRectBorder(width: number, height: number, radius: number, y: number) {
  const halfWidth = width / 2
  const halfHeight = height / 2
  const points: THREE.Vector3[] = []
  const addArc = (cx: number, cz: number, start: number, end: number) => {
    const segments = 8

    for (let i = 0; i <= segments; i += 1) {
      const angle = start + ((end - start) * i) / segments
      points.push(new THREE.Vector3(cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius))
    }
  }

  addArc(halfWidth - radius, -halfHeight + radius, -Math.PI / 2, 0)
  addArc(halfWidth - radius, halfHeight - radius, 0, Math.PI / 2)
  addArc(-halfWidth + radius, halfHeight - radius, Math.PI / 2, Math.PI)
  addArc(-halfWidth + radius, -halfHeight + radius, Math.PI, (Math.PI * 3) / 2)

  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material = new THREE.LineBasicMaterial({
    color: '#b9b9b9',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  })
  const border = new THREE.LineLoop(geometry, material)
  border.renderOrder = 1

  return border
}

function createWorkbenchGrid(width: number, height: number, divisions: number, majorEvery: number, y: number) {
  const group = new THREE.Group()
  const ordinary: number[] = []
  const major: number[] = []
  const halfWidth = width / 2
  const halfHeight = height / 2

  for (let i = 0; i <= divisions; i += 1) {
    const x = -halfWidth + (width * i) / divisions
    const z = -halfHeight + (height * i) / divisions
    const target = i % majorEvery === 0 ? major : ordinary

    target.push(x, y, -halfHeight, x, y, halfHeight)
    target.push(-halfWidth, y, z, halfWidth, y, z)
  }

  const createLines = (vertices: number[], color: string, opacity: number) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    })
    const lines = new THREE.LineSegments(geometry, material)
    lines.renderOrder = 1

    return lines
  }

  group.add(createLines(ordinary, '#d2d2d2', 0.18))
  group.add(createLines(major, '#b8b8b8', 0.22))

  return group
}

function vec3ToThree(point: Vec3) {
  return new THREE.Vector3(point[0], point[1], point[2])
}

function threeToVec3(point: THREE.Vector3): Vec3 {
  return [point.x, point.y, point.z]
}

function physicalNormal(face: PaperFace) {
  return new THREE.Vector3(face.normal[0], face.normal[1], face.normal[2]).normalize()
}

function visibleOffsetNormal(face: PaperFace) {
  const normal = physicalNormal(face)

  if (normal.y < 0) {
    normal.multiplyScalar(-1)
  }

  return normal
}

function displayPoint(face: PaperFace, point: Vec2, surfaceOffset = 0, layerOffset = 0) {
  const world = vec3ToThree(faceWorldPoint(face, point))
  const normal = visibleOffsetNormal(face)

  return world.add(normal.multiplyScalar(layerOffset + surfaceOffset))
}

function paperSurfacePoint(face: PaperFace, point: Vec2, surfaceOffset: number, layerOffset: number) {
  const world = vec3ToThree(faceWorldPoint(face, point))
  const trueNormal = physicalNormal(face)
  const layerNormal = visibleOffsetNormal(face)

  return world.add(trueNormal.multiplyScalar(surfaceOffset)).add(layerNormal.multiplyScalar(layerOffset))
}

function createFaceGeometry(face: PaperFace, surfaceOffset: number, layerOffset: number) {
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  face.polygon.forEach((point) => {
    const world = displayPoint(face, point, surfaceOffset, layerOffset)
    vertices.push(world.x, world.y, world.z)
    uvs.push((point.x + 1) / 2, (point.y + 1) / 2)
  })

  for (let i = 1; i < face.polygon.length - 1; i += 1) {
    indices.push(0, i + 1, i)
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  return geometry
}

function createPaperFaceGeometry(face: PaperFace, surfaceOffset: number, layerOffset: number) {
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  face.polygon.forEach((point) => {
    const world = paperSurfacePoint(face, point, surfaceOffset, layerOffset)
    vertices.push(world.x, world.y, world.z)
    uvs.push((point.x + 1) / 2, (point.y + 1) / 2)
  })

  for (let i = 1; i < face.polygon.length - 1; i += 1) {
    indices.push(0, i + 1, i)
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  return geometry
}

function createPaperEdgeGeometry(face: PaperFace, layerOffset: number) {
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = []
  const indices: number[] = []

  for (let i = 0; i < face.polygon.length; i += 1) {
    const start = face.polygon[i]
    const end = face.polygon[(i + 1) % face.polygon.length]
    const frontStart = paperSurfacePoint(face, start, PAPER_THICKNESS / 2, layerOffset)
    const frontEnd = paperSurfacePoint(face, end, PAPER_THICKNESS / 2, layerOffset)
    const backEnd = paperSurfacePoint(face, end, -PAPER_THICKNESS / 2, layerOffset)
    const backStart = paperSurfacePoint(face, start, -PAPER_THICKNESS / 2, layerOffset)
    const base = vertices.length / 3

    vertices.push(
      frontStart.x,
      frontStart.y,
      frontStart.z,
      frontEnd.x,
      frontEnd.y,
      frontEnd.z,
      backEnd.x,
      backEnd.y,
      backEnd.z,
      backStart.x,
      backStart.y,
      backStart.z,
    )
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  return geometry
}

function materialSettingsForPaper(paper: PaperPreset) {
  if (paper.finish === 'neon') {
    return {
      frontRoughness: 0.86,
      backRoughness: 0.97,
      edgeRoughness: 0.95,
      frontMetalness: 0,
      edgeMetalness: 0,
      emissive: new THREE.Color(paper.accent),
      emissiveIntensity: 0.08,
    }
  }

  if (paper.finish === 'holographic') {
    return {
      frontRoughness: 0.48,
      backRoughness: 0.94,
      edgeRoughness: 0.82,
      frontMetalness: 0.1,
      edgeMetalness: 0.04,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.015,
    }
  }

  if (paper.finish === 'pearlescent') {
    return {
      frontRoughness: 0.58,
      backRoughness: 0.96,
      edgeRoughness: 0.9,
      frontMetalness: 0.03,
      edgeMetalness: 0.01,
      emissive: new THREE.Color(paper.back),
      emissiveIntensity: 0.025,
    }
  }

  if (paper.finish === 'metallic') {
    return {
      frontRoughness: 0.38,
      backRoughness: 0.94,
      edgeRoughness: 0.72,
      frontMetalness: 0.22,
      edgeMetalness: 0.08,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 0,
    }
  }

  if (paper.finish === 'translucentLook') {
    return {
      frontRoughness: 1,
      backRoughness: 1,
      edgeRoughness: 1,
      frontMetalness: 0,
      edgeMetalness: 0,
      emissive: new THREE.Color(paper.back),
      emissiveIntensity: 0.018,
    }
  }

  return {
    frontRoughness: 0.96,
    backRoughness: 0.98,
    edgeRoughness: 0.99,
    frontMetalness: 0,
    edgeMetalness: 0,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
  }
}

function edgeColorForPaper(paper: PaperPreset) {
  return new THREE.Color(paper.front)
    .lerp(new THREE.Color(paper.back), 0.42)
    .multiplyScalar(paper.category === 'special' ? 0.62 : 0.72)
}

function createLine(
  points: THREE.Vector3[],
  color: string,
  dashed = false,
  opacity = 1,
  depthTest = false,
  renderOrder = 20,
) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material = dashed
    ? new THREE.LineDashedMaterial({
        color,
        dashSize: 0.05,
        gapSize: 0.035,
        depthTest,
        linewidth: 1,
        opacity,
        transparent: opacity < 1,
      })
    : new THREE.LineBasicMaterial({
        color,
        depthTest,
        linewidth: 1,
        opacity,
        transparent: opacity < 1,
      })
  const line = new THREE.Line(geometry, material)
  line.renderOrder = renderOrder

  if (dashed) {
    line.computeLineDistances()
  }

  return line
}

function createEndpointMarker(position: THREE.Vector3, color: string) {
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 16, 16),
    new THREE.MeshBasicMaterial({ color, depthTest: false }),
  )

  marker.position.copy(position)
  marker.renderOrder = 24

  return marker
}

function createHingeLine(points: [Vec3, Vec3], color: string, opacity: number, renderOrder: number) {
  return createLine(points.map(vec3ToThree), color, false, opacity, false, renderOrder)
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
      child.geometry.dispose()
      const material = child.material

      if (Array.isArray(material)) {
        material.forEach((item) => {
          const mapped = item as THREE.MeshStandardMaterial
          mapped.map?.dispose()
          item.dispose()
        })
      } else {
        const mapped = material as THREE.MeshStandardMaterial
        mapped.map?.dispose()
        material.dispose()
      }
    }
  })
}

function setGridOpacity(grid: THREE.GridHelper, opacity: number) {
  const material = grid.material
  grid.visible = opacity > 0

  if (Array.isArray(material)) {
    material.forEach((item) => {
      item.opacity = opacity
      item.transparent = true
      item.needsUpdate = true
    })
    return
  }

  material.opacity = opacity
  material.transparent = true
  material.needsUpdate = true
}

function createFaceOverlay(
  face: PaperFace,
  color: string,
  opacity: number,
  surfaceOffset: number,
  layerOffset: number,
) {
  const geometry = createFaceGeometry(face, surfaceOffset, layerOffset)
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const overlay = new THREE.Mesh(geometry, material)

  overlay.userData.faceId = face.id
  overlay.renderOrder = 18

  return overlay
}

function lineToWorldPoints(face: PaperFace, p1: Vec2, p2: Vec2, surfaceOffset = 0.04, layerOffset = 0) {
  return [displayPoint(face, p1, surfaceOffset, layerOffset), displayPoint(face, p2, surfaceOffset, layerOffset)]
}

function polygonCenter(points: Vec2[]): Vec2 {
  const sum = points.reduce(
    (acc, point) => ({
      x: acc.x + point.x,
      y: acc.y + point.y,
    }),
    { x: 0, y: 0 },
  )

  return {
    x: sum.x / Math.max(1, points.length),
    y: sum.y / Math.max(1, points.length),
  }
}

function isPointInsidePolygon(point: Vec2, polygon: Vec2[]) {
  let inside = false

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const current = polygon[i]
    const previous = polygon[j]
    const intersects =
      current.y > point.y !== previous.y > point.y &&
      point.x < ((previous.x - current.x) * (point.y - current.y)) / (previous.y - current.y) + current.x

    if (intersects) {
      inside = !inside
    }
  }

  return inside || polygon.some((vertex, index) => {
    const next = polygon[(index + 1) % polygon.length]
    const closest = closestPointOnSegment(point, vertex, next)

    return lineLength(point, closest) < 0.006
  })
}

function closestPointOnSegment(point: Vec2, start: Vec2, end: Vec2): Vec2 {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy

  if (lengthSquared < 0.000001) {
    return start
  }

  const t = Math.min(1, Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))

  return {
    x: start.x + dx * t,
    y: start.y + dy * t,
  }
}

function segmentIntersection(aStart: Vec2, aEnd: Vec2, bStart: Vec2, bEnd: Vec2) {
  const aDx = aEnd.x - aStart.x
  const aDy = aEnd.y - aStart.y
  const bDx = bEnd.x - bStart.x
  const bDy = bEnd.y - bStart.y
  const denominator = aDx * bDy - aDy * bDx

  if (Math.abs(denominator) < 0.000001) {
    return null
  }

  const deltaX = bStart.x - aStart.x
  const deltaY = bStart.y - aStart.y
  const t = (deltaX * bDy - deltaY * bDx) / denominator
  const u = (deltaX * aDy - deltaY * aDx) / denominator

  if (t < -0.001 || t > 1.001 || u < -0.001 || u > 1.001) {
    return null
  }

  return {
    x: aStart.x + aDx * t,
    y: aStart.y + aDy * t,
  }
}

function addSnapCandidate(candidates: SnapCandidate[], candidate: SnapCandidate) {
  const existing = candidates.find((item) => lineLength(item.point, candidate.point) < SNAP_MERGE_DISTANCE)

  if (!existing) {
    candidates.push(candidate)
    return
  }

  if (candidate.kind === 'intersection' || (candidate.kind === 'corner' && existing.kind === 'midpoint')) {
    existing.kind = candidate.kind
    existing.point = candidate.point
  }
}

function facesShareSnapPlane(baseFace: PaperFace, face: PaperFace) {
  const baseNormal = vec3ToThree(baseFace.normal).normalize()
  const normal = vec3ToThree(face.normal).normalize()
  const normalDot = Math.abs(baseNormal.dot(normal))
  const planePoint = vec3ToThree(faceWorldPoint(baseFace, baseFace.polygon[0]))
  const facePoint = vec3ToThree(faceWorldPoint(face, face.polygon[0]))
  const distance = Math.abs(facePoint.sub(planePoint).dot(baseNormal))

  return normalDot > Math.cos((3 * Math.PI) / 180) && distance < 0.012
}

function createSnapData(state: PaperState, face: PaperFace) {
  const candidates: SnapCandidate[] = []
  const guides: SnapGuide[] = []

  face.polygon.forEach((point) => addSnapCandidate(candidates, { point, kind: 'corner' }))
  addSnapCandidate(candidates, { point: polygonCenter(face.polygon), kind: 'center' })

  for (let i = 0; i < face.polygon.length; i += 1) {
    const start = face.polygon[i]
    const end = face.polygon[(i + 1) % face.polygon.length]

    guides.push({ start, end })
    addSnapCandidate(candidates, {
      point: {
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
      },
      kind: 'midpoint',
    })
  }

  state.faces.forEach((otherFace) => {
    if (otherFace.id === face.id || !facesShareSnapPlane(face, otherFace)) {
      return
    }

    const projected = otherFace.polygon.map((point) => worldToFacePoint(face, faceWorldPoint(otherFace, point)))

    projected.forEach((point) => {
      if (isPointInsidePolygon(point, face.polygon)) {
        addSnapCandidate(candidates, { point, kind: 'intersection' })
      }
    })

    for (let otherIndex = 0; otherIndex < projected.length; otherIndex += 1) {
      const start = projected[otherIndex]
      const end = projected[(otherIndex + 1) % projected.length]

      if (isPointInsidePolygon(start, face.polygon) || isPointInsidePolygon(end, face.polygon)) {
        guides.push({ start, end })
      }

      for (let faceIndex = 0; faceIndex < face.polygon.length; faceIndex += 1) {
        const faceStart = face.polygon[faceIndex]
        const faceEnd = face.polygon[(faceIndex + 1) % face.polygon.length]
        const intersection = segmentIntersection(start, end, faceStart, faceEnd)

        if (intersection) {
          addSnapCandidate(candidates, { point: intersection, kind: 'intersection' })
        }
      }
    }
  })

  return { candidates, guides }
}

function screenDistance(runtime: CanvasRuntime, face: PaperFace, point: Vec2, event: React.PointerEvent<HTMLDivElement>) {
  const rect = runtime.renderer.domElement.getBoundingClientRect()
  const world = displayPoint(face, point, 0.07)
  const projected = world.project(runtime.camera)
  const screenX = ((projected.x + 1) / 2) * rect.width + rect.left
  const screenY = ((1 - projected.y) / 2) * rect.height + rect.top

  return Math.hypot(screenX - event.clientX, screenY - event.clientY)
}

function snapPointOnFace(
  runtime: CanvasRuntime,
  event: React.PointerEvent<HTMLDivElement>,
  face: PaperFace,
  point: Vec2,
  state: PaperState,
) {
  const snapData = createSnapData(state, face)
  let bestCandidate: { point: Vec2; distance: number; kind: SnapCandidate['kind'] } | null = null

  for (const candidate of snapData.candidates) {
    const distance = screenDistance(runtime, face, candidate.point, event)

    if (distance <= SNAP_SCREEN_RADIUS && (!bestCandidate || distance < bestCandidate.distance)) {
      bestCandidate = {
        point: candidate.point,
        distance,
        kind: candidate.kind,
      }
    }
  }

  if (bestCandidate) {
    return {
      point: bestCandidate.point,
      snapped: true,
      kind: bestCandidate.kind,
    }
  }

  let bestGuide: { point: Vec2; distance: number } | null = null

  for (const guide of snapData.guides) {
    const guidePoint = closestPointOnSegment(point, guide.start, guide.end)
    const distance = screenDistance(runtime, face, guidePoint, event)

    if (distance <= SNAP_GUIDE_RADIUS && (!bestGuide || distance < bestGuide.distance)) {
      bestGuide = {
        point: guidePoint,
        distance,
      }
    }
  }

  if (bestGuide) {
    return {
      point: bestGuide.point,
      snapped: true,
      kind: 'intersection' as const,
    }
  }

  return {
    point,
    snapped: false,
    kind: null,
  }
}

function createSnapNodeMarker(face: PaperFace, candidate: SnapCandidate, layerOffset: number) {
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(candidate.kind === 'midpoint' ? 0.011 : 0.014, 12, 12),
    new THREE.MeshBasicMaterial({
      color: candidate.kind === 'intersection' ? '#37b891' : '#2f9de7',
      transparent: true,
      opacity: candidate.kind === 'midpoint' ? 0.58 : 0.78,
      depthTest: false,
    }),
  )

  marker.position.copy(displayPoint(face, candidate.point, 0.072, layerOffset))
  marker.renderOrder = 23

  return marker
}

function makeArcPoints(face: PaperFace, draft: DraftFold, layerOffset = 0) {
  const dx = draft.p2.x - draft.p1.x
  const dy = draft.p2.y - draft.p1.y
  const length = Math.hypot(dx, dy)

  if (length < 0.001) {
    return []
  }

  const center = {
    x: (draft.p1.x + draft.p2.x) / 2,
    y: (draft.p1.y + draft.p2.y) / 2,
  }
  const normal = {
    x: (-dy / length) * draft.side,
    y: (dx / length) * draft.side,
  }
  const radius = Math.min(0.32, Math.max(0.14, length * 0.22))
  const startAngle = Math.atan2(normal.y, normal.x)
  const endAngle = startAngle - (draft.angle * Math.PI) / 180
  const segments = 18
  const points: THREE.Vector3[] = []

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments
    const angle = startAngle + (endAngle - startAngle) * t
    const local = {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    }
    points.push(displayPoint(face, local, 0.06, layerOffset))
  }

  return points
}

function createDisplayOffsets(state: PaperState) {
  const offsets = new Map<string, number>()

  state.faces.forEach((face) => {
    const stack = getLayerStack(state, face.id)

    if (stack.length <= 1) {
      return
    }

    stack.forEach((faceId, index) => {
      const offset = (stack.length - index - 1) * LAYER_DISPLAY_GAP
      offsets.set(faceId, Math.max(offsets.get(faceId) ?? 0, offset))
    })
  })

  return offsets
}

function findTopFaceId(runtime: CanvasRuntime, event: React.PointerEvent<HTMLDivElement>) {
  const rect = runtime.renderer.domElement.getBoundingClientRect()

  runtime.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  runtime.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  runtime.raycaster.setFromCamera(runtime.pointer, runtime.camera)

  const hits = runtime.raycaster.intersectObjects(runtime.paperLayer.children, true)

  for (const hit of hits) {
    const faceId = hit.object.userData.faceId

    if (typeof faceId === 'string') {
      return faceId
    }
  }

  return null
}

function worldToScreen(runtime: CanvasRuntime, point: Vec3) {
  const rect = runtime.renderer.domElement.getBoundingClientRect()
  const projected = vec3ToThree(point).project(runtime.camera)

  return {
    x: ((projected.x + 1) / 2) * rect.width + rect.left,
    y: ((1 - projected.y) / 2) * rect.height + rect.top,
    z: projected.z,
  }
}

function screenDistanceToSegment(
  point: { x: number; y: number },
  start: { x: number; y: number },
  end: { x: number; y: number },
) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy

  if (lengthSquared < 0.000001) {
    return Math.hypot(point.x - start.x, point.y - start.y)
  }

  const t = Math.min(1, Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))
  const closest = {
    x: start.x + dx * t,
    y: start.y + dy * t,
  }

  return Math.hypot(point.x - closest.x, point.y - closest.y)
}

function findHingeHitId(runtime: CanvasRuntime, event: React.PointerEvent<HTMLDivElement>, state: PaperState) {
  const pointer = { x: event.clientX, y: event.clientY }
  const facesById = new Map(state.faces.map((face) => [face.id, face]))
  const candidates = state.hinges.flatMap((hinge) => {
    const segment = hingeWorldSegment(state, hinge)

    if (!segment) {
      return []
    }

    const start = worldToScreen(runtime, segment[0])
    const end = worldToScreen(runtime, segment[1])
    const distance = screenDistanceToSegment(pointer, start, end)

    if (distance > 12) {
      return []
    }

    const layer = Math.max(
      facesById.get(hinge.faceA)?.layerOrder ?? 0,
      facesById.get(hinge.faceB)?.layerOrder ?? 0,
    )
    const depth = Math.min(start.z, end.z)

    return [
      {
        hingeId: hinge.id,
        distance,
        layer,
        depth,
      },
    ]
  })

  candidates.sort((a, b) => a.distance - b.distance || b.layer - a.layer || a.depth - b.depth)

  return candidates[0]?.hingeId ?? null
}

function pointOnFacePlane(
  runtime: CanvasRuntime,
  event: React.PointerEvent<HTMLDivElement>,
  face: PaperFace,
) {
  const rect = runtime.renderer.domElement.getBoundingClientRect()

  runtime.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  runtime.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  runtime.raycaster.setFromCamera(runtime.pointer, runtime.camera)

  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
    vec3ToThree(face.normal).normalize(),
    vec3ToThree(faceWorldPoint(face, face.polygon[0])),
  )
  const hit = new THREE.Vector3()

  if (!runtime.raycaster.ray.intersectPlane(plane, hit)) {
    return null
  }

  return worldToFacePoint(face, threeToVec3(hit))
}

function pointOnWorkbenchPlane(runtime: CanvasRuntime, event: React.PointerEvent<HTMLDivElement>) {
  const rect = runtime.renderer.domElement.getBoundingClientRect()

  runtime.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  runtime.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  runtime.raycaster.setFromCamera(runtime.pointer, runtime.camera)

  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()

  if (!runtime.raycaster.ray.intersectPlane(plane, hit)) {
    return null
  }

  return hit
}

function clampVerticalDelta(state: PaperState, requestedDelta: number) {
  const heights = state.faces.flatMap((face) => faceWorldPolygon(face).map((point) => point[1]))

  if (heights.length === 0) {
    return 0
  }

  const minHeight = Math.min(...heights)
  const maxHeight = Math.max(...heights)

  return Math.min(MAX_PAPER_HEIGHT - maxHeight, Math.max(MIN_PAPER_HEIGHT - minHeight, requestedDelta))
}

function renderFaceMeshes(
  paperLayer: THREE.Group,
  state: PaperState,
  paper: PaperPreset,
  selectedTarget: SelectedTarget | null,
  hingeAdjustmentMovingFaceIds: string[],
) {
  const texture = makePaperTexture(paper)
  const materialSettings = materialSettingsForPaper(paper)
  const selectedStack = new Set(selectedTarget?.stackFaceIds ?? [])
  const movingFaceIds = new Set(hingeAdjustmentMovingFaceIds)
  const displayOffsets = createDisplayOffsets(state)

  state.faces.forEach((face) => {
    const isSelected = selectedTarget?.faceId === face.id
    const inSelectedStack = selectedTarget?.mode === 'stack' && selectedStack.has(face.id)
    const layerOffset = displayOffsets.get(face.id) ?? 0
    const frontGeometry = createPaperFaceGeometry(face, PAPER_THICKNESS / 2, layerOffset)
    const backGeometry = createPaperFaceGeometry(face, -PAPER_THICKNESS / 2, layerOffset)
    const edgeGeometry = createPaperEdgeGeometry(face, layerOffset)
    const frontMaterial = new THREE.MeshStandardMaterial({
      color: paper.front,
      map: texture?.clone() ?? undefined,
      roughness: materialSettings.frontRoughness,
      metalness: materialSettings.frontMetalness,
      emissive: materialSettings.emissive,
      emissiveIntensity: materialSettings.emissiveIntensity,
      side: THREE.FrontSide,
    })
    const backMaterial = new THREE.MeshStandardMaterial({
      color: paper.back,
      roughness: materialSettings.backRoughness,
      metalness: 0,
      side: THREE.BackSide,
    })
    const edgeMaterial = new THREE.MeshStandardMaterial({
      color: edgeColorForPaper(paper),
      roughness: materialSettings.edgeRoughness,
      metalness: materialSettings.edgeMetalness,
      side: THREE.DoubleSide,
    })
    const front = new THREE.Mesh(frontGeometry, frontMaterial)
    const back = new THREE.Mesh(backGeometry, backMaterial)
    const edge = new THREE.Mesh(edgeGeometry, edgeMaterial)

    front.userData.faceId = face.id
    back.userData.faceId = face.id
    edge.userData.faceId = face.id
    front.castShadow = true
    back.castShadow = true
    edge.castShadow = true
    edge.receiveShadow = true
    front.renderOrder = face.layerOrder
    back.renderOrder = face.layerOrder
    edge.renderOrder = face.layerOrder
    paperLayer.add(front, back, edge)

    if (movingFaceIds.has(face.id)) {
      paperLayer.add(createFaceOverlay(face, '#38a9ff', 0.1, 0.034, layerOffset))
    }

    if (selectedTarget && isSelected) {
      paperLayer.add(createFaceOverlay(face, '#38a9ff', 0.14, 0.032, layerOffset))
    } else if (selectedTarget && inSelectedStack) {
      paperLayer.add(createFaceOverlay(face, '#53c9a4', 0.08, 0.03, layerOffset))
    }
  })

  texture?.dispose()
}

function renderHingeOverlays(
  overlayLayer: THREE.Group,
  state: PaperState,
  activeTool: InteractionTool,
  selectedHingeId: string | null,
  hoveredHingeId: string | null,
) {
  if (activeTool !== 'select' && !selectedHingeId) {
    return
  }

  const selectedFoldId = state.hinges.find((hinge) => hinge.id === selectedHingeId)?.foldId ?? null

  state.hinges.forEach((hinge) => {
    const segment = hingeWorldSegment(state, hinge)

    if (!segment) {
      return
    }

    const isSelected = Boolean(selectedFoldId && hinge.foldId === selectedFoldId)
    const isHovered = hinge.id === hoveredHingeId
    const color = isSelected ? '#2f9de7' : isHovered ? '#38a9ff' : '#7895a8'
    const opacity = isSelected ? 0.95 : isHovered ? 0.8 : 0.34
    const renderOrder = isSelected ? 31 : isHovered ? 30 : 22

    overlayLayer.add(createHingeLine(segment, color, opacity, renderOrder))
  })
}

function renderOverlays(
  overlayLayer: THREE.Group,
  baseState: PaperState,
  displayState: PaperState,
  draftFold: DraftFold | null,
  hingeAdjustmentDraft: HingeAdjustmentDraft | null,
  tutorialTarget: TutorialStep | null,
  selectedTarget: SelectedTarget | null,
  activeTool: InteractionTool,
  creaseMode: 'free' | 'node',
  selectedHingeId: string | null,
  hoveredHingeId: string | null,
) {
  renderHingeOverlays(
    overlayLayer,
    hingeAdjustmentDraft ? displayState : baseState,
    activeTool,
    selectedHingeId,
    hoveredHingeId,
  )

  const selectedFace = findFace(baseState, draftFold?.faceId ?? selectedTarget?.faceId)
  const displayOffsets = createDisplayOffsets(baseState)

  if (!selectedFace) {
    return
  }

  const layerOffset = displayOffsets.get(selectedFace.id) ?? 0

  if (activeTool === 'crease' && creaseMode === 'node') {
    const snapData = createSnapData(baseState, selectedFace)

    snapData.candidates.slice(0, 80).forEach((candidate) => {
      overlayLayer.add(createSnapNodeMarker(selectedFace, candidate, layerOffset))
    })
  }

  if (tutorialTarget && !draftFold) {
    const tutorialPoints = lineToWorldPoints(selectedFace, tutorialTarget.p1, tutorialTarget.p2, 0.055, layerOffset)
    overlayLayer.add(createLine(tutorialPoints, '#38a9ff', true, 0.8))
  }

  if (!draftFold) {
    return
  }

  const draftColor = draftFold.blocked ? '#ff766f' : draftFold.kind === 'mountain' ? '#ff766f' : '#37b891'
  const linePoints = lineToWorldPoints(selectedFace, draftFold.p1, draftFold.p2, 0.065, layerOffset)
  const arcPoints = makeArcPoints(selectedFace, draftFold, layerOffset)

  overlayLayer.add(createLine(linePoints, draftColor, true, 1))
  overlayLayer.add(createEndpointMarker(linePoints[0], draftColor))
  overlayLayer.add(createEndpointMarker(linePoints[1], draftColor))

  if (arcPoints.length > 1) {
    overlayLayer.add(createLine(arcPoints, '#2f9de7', false, 0.95))
    overlayLayer.add(createEndpointMarker(arcPoints[arcPoints.length - 1], '#2f9de7'))
  }
}

export function OrigamiCanvas({
  paper,
  paperState,
  draftFold,
  hingeAdjustmentDraft,
  tutorialTarget,
  activeTool,
  creaseMode,
  moveMode,
  selectedTarget,
  selectedHingeId,
  hingeAdjustmentMovingFaceIds,
  foldTargetMode,
  viewResetKey,
  onDraftFold,
  onMovePaper,
  onSelectTarget,
  onSelectHinge,
  onStatus,
  onToolChange,
}: OrigamiCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const runtimeRef = useRef<CanvasRuntime | null>(null)
  const [hoveredHingeId, setHoveredHingeId] = useState<string | null>(null)
  const stateRef = useRef(paperState)
  const draftRef = useRef(draftFold)
  const selectedRef = useRef(selectedTarget)
  const activeToolRef = useRef(activeTool)
  const creaseModeRef = useRef(creaseMode)
  const moveModeRef = useRef(moveMode)
  const targetModeRef = useRef(foldTargetMode)
  const dragStartRef = useRef<DragStart | null>(null)

  useEffect(() => {
    stateRef.current = paperState
  }, [paperState])

  useEffect(() => {
    draftRef.current = draftFold
  }, [draftFold])

  useEffect(() => {
    selectedRef.current = selectedTarget
  }, [selectedTarget])

  useEffect(() => {
    targetModeRef.current = foldTargetMode
  }, [foldTargetMode])

  useEffect(() => {
    activeToolRef.current = activeTool

    const runtime = runtimeRef.current

    if (runtime) {
      runtime.controls.enabled = activeTool === 'view'

      if (activeTool !== 'crease') {
        setGridOpacity(runtime.grid, 0)
      }
    }
  }, [activeTool])

  useEffect(() => {
    creaseModeRef.current = creaseMode
  }, [creaseMode])

  useEffect(() => {
    moveModeRef.current = moveMode
  }, [moveMode])

  useEffect(() => {
    const container = containerRef.current

    if (!container) {
      return undefined
    }

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#c8c8c8')

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
    camera.position.set(2.7, 2.3, 3.2)
    camera.lookAt(0, 0, 0)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.enabled = activeToolRef.current === 'view'
    controls.minDistance = 2
    controls.maxDistance = 6
    controls.maxPolarAngle = Math.PI * 0.48
    controls.target.set(0, 0, 0)

    const ambient = new THREE.HemisphereLight('#ffffff', '#c8c8c8', 1.32)
    scene.add(ambient)

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.75)
    keyLight.position.set(2.35, 4.4, 2.15)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 0.5
    keyLight.shadow.camera.far = 8
    keyLight.shadow.camera.left = -3
    keyLight.shadow.camera.right = 3
    keyLight.shadow.camera.top = 3
    keyLight.shadow.camera.bottom = -3
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight('#f1f1f1', 0.64)
    rimLight.position.set(-2.6, 2.2, -2.9)
    scene.add(rimLight)

    const sideLight = new THREE.DirectionalLight('#f3f3f3', 0.28)
    sideLight.position.set(-3.2, 1.15, 1.2)
    scene.add(sideLight)

    const workbenchTexture = makeWorkbenchTexture()

    const baseTable = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 8.4),
      new THREE.MeshBasicMaterial({
        color: '#c8c8c8',
      }),
    )
    baseTable.rotation.x = -Math.PI / 2
    baseTable.position.y = -0.06
    baseTable.receiveShadow = true
    scene.add(baseTable)

    const workMat = new THREE.Mesh(
      createRoundedRectGeometry(WORK_MAT_WIDTH, WORK_MAT_HEIGHT, 0.14),
      new THREE.MeshStandardMaterial({
        color: '#e1e1e1',
        map: workbenchTexture ?? undefined,
        roughness: 0.98,
        metalness: 0,
      }),
    )
    workMat.position.y = WORK_MAT_Y
    workMat.receiveShadow = true
    scene.add(workMat)

    const matBorder = createRoundedRectBorder(WORK_MAT_WIDTH, WORK_MAT_HEIGHT, 0.14, WORK_MAT_Y + 0.003)
    scene.add(matBorder)

    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.7, 2.7),
      new THREE.ShadowMaterial({ color: '#4e4e4e', opacity: 0.13 }),
    )
    contactShadow.rotation.x = -Math.PI / 2
    contactShadow.position.y = WORK_MAT_Y + 0.004
    contactShadow.receiveShadow = true
    scene.add(contactShadow)

    const workbenchGrid = createWorkbenchGrid(WORK_MAT_WIDTH - 0.32, WORK_MAT_HEIGHT - 0.32, 30, 5, WORK_MAT_Y + 0.006)
    scene.add(workbenchGrid)

    const grid = new THREE.GridHelper(2.4, 12, '#8fc7ef', '#d9e4ec')
    grid.position.y = -0.01
    setGridOpacity(grid, 0)
    scene.add(grid)

    const paperLayer = new THREE.Group()
    const overlayLayer = new THREE.Group()
    scene.add(paperLayer, overlayLayer)

    const runtime: CanvasRuntime = {
      scene,
      camera,
      renderer,
      controls,
      raycaster: new THREE.Raycaster(),
      pointer: new THREE.Vector2(),
      paperLayer,
      overlayLayer,
      grid,
      animationId: 0,
    }

    runtimeRef.current = runtime

    const resize = () => {
      const rect = container.getBoundingClientRect()
      const width = Math.max(1, rect.width)
      const height = Math.max(1, rect.height)

      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()

    const animate = () => {
      runtime.animationId = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }

    animate()

    return () => {
      cancelAnimationFrame(runtime.animationId)
      observer.disconnect()
      controls.dispose()
      disposeObject(scene)
      renderer.dispose()
      renderer.domElement.remove()
      runtimeRef.current = null
    }
  }, [])

  useEffect(() => {
    const runtime = runtimeRef.current

    if (!runtime) {
      return
    }

    const foldPreviewState = previewFoldState(paperState, draftFold)
    const displayState = previewHingeAdjustmentState(foldPreviewState, hingeAdjustmentDraft)

    if (!dragStartRef.current) {
      setGridOpacity(runtime.grid, 0)
    }

    disposeObject(runtime.paperLayer)
    runtime.paperLayer.clear()
    disposeObject(runtime.overlayLayer)
    runtime.overlayLayer.clear()

    renderFaceMeshes(runtime.paperLayer, displayState, paper, selectedTarget, hingeAdjustmentMovingFaceIds)
    renderOverlays(
      runtime.overlayLayer,
      paperState,
      displayState,
      draftFold,
      hingeAdjustmentDraft,
      tutorialTarget,
      selectedTarget,
      activeTool,
      creaseMode,
      selectedHingeId,
      hoveredHingeId,
    )
  }, [
    activeTool,
    creaseMode,
    draftFold,
    hingeAdjustmentDraft,
    hingeAdjustmentMovingFaceIds,
    hoveredHingeId,
    paper,
    paperState,
    selectedHingeId,
    selectedTarget,
    tutorialTarget,
  ])

  useEffect(() => {
    const runtime = runtimeRef.current

    if (!runtime) {
      return
    }

    runtime.camera.position.set(2.7, 2.3, 3.2)
    runtime.controls.target.set(0, 0, 0)
    runtime.controls.update()
  }, [viewResetKey])

  function selectFace(faceId: string) {
    const target = createSelectedTarget(stateRef.current, faceId, targetModeRef.current)

    onSelectTarget(target)

    if (target) {
      onStatus(target.layerCount > 1 ? `当前：${target.layerCount} 层，可整叠折` : '已选中 1 个纸面')
    }

    return target
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return
    }

    const runtime = runtimeRef.current

    if (!runtime) {
      return
    }

    if (activeToolRef.current === 'view') {
      onStatus('视角工具：拖动画布旋转查看层次')
      return
    }

    const hitFaceId = findTopFaceId(runtime, event)

    if (activeToolRef.current === 'select') {
      const hitHingeId = findHingeHitId(runtime, event, stateRef.current)

      if (hitHingeId) {
        onSelectHinge(hitHingeId)
        setHoveredHingeId(hitHingeId)
        return
      }
    }

    if (activeToolRef.current === 'select') {
      if (hitFaceId) {
        onSelectHinge(null)
        selectFace(hitFaceId)
      } else {
        onSelectHinge(null)
        onSelectTarget(null)
        onStatus('已取消选择')
      }

      return
    }

    if (activeToolRef.current === 'move') {
      const point = pointOnWorkbenchPlane(runtime, event)

      if (!point) {
        return
      }

      if (draftRef.current) {
        onDraftFold(null)
      }

      const mode = event.shiftKey ? 'vertical' : moveModeRef.current

      event.currentTarget.setPointerCapture(event.pointerId)
      dragStartRef.current = {
        kind: 'move',
        mode,
        point,
        clientY: event.clientY,
      }
      runtime.controls.enabled = false
      setGridOpacity(runtime.grid, 0)
      onStatus(mode === 'vertical' ? '垂直移动：上下拖动调整高度' : '平面移动：拖动折纸在工作台上移动')
      return
    }

    if (activeToolRef.current !== 'crease') {
      return
    }

    if (draftRef.current) {
      onStatus('先确认或取消当前折痕')
      return
    }

    const faceId = hitFaceId ?? selectedRef.current?.faceId

    if (!faceId) {
      onStatus('先点选一个纸面')
      onToolChange('select')
      return
    }

    const selectedFace = findFace(stateRef.current, faceId)

    if (!selectedFace) {
      return
    }

    if (!selectedRef.current || selectedRef.current.faceId !== faceId) {
      selectFace(faceId)
    }

    const point = pointOnFacePlane(runtime, event, selectedFace)

    if (!point) {
      return
    }

    const snap = creaseModeRef.current === 'node' ? snapPointOnFace(runtime, event, selectedFace, point, stateRef.current) : null

    event.currentTarget.setPointerCapture(event.pointerId)
    dragStartRef.current = {
      kind: 'crease',
      faceId,
      point: snap?.point ?? point,
      snapped: Boolean(snap?.snapped),
    }
    runtime.controls.enabled = false
    setGridOpacity(runtime.grid, 0.13)
    onStatus(snap?.snapped ? '已吸附节点，继续向外拖出折痕' : '在当前纸面拖动画出折痕')
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current
    const runtime = runtimeRef.current

    if (!runtime) {
      return
    }

    if (!start) {
      if (activeToolRef.current === 'select') {
        const hitHingeId = findHingeHitId(runtime, event, stateRef.current)

        setHoveredHingeId((current) => (current === hitHingeId ? current : hitHingeId))
      }

      return
    }

    if (start.kind === 'move') {
      const nextMode = event.shiftKey ? 'vertical' : moveModeRef.current

      if (nextMode !== start.mode) {
        dragStartRef.current = {
          kind: 'move',
          mode: nextMode,
          point: pointOnWorkbenchPlane(runtime, event) ?? start.point,
          clientY: event.clientY,
        }
        onStatus(nextMode === 'vertical' ? '垂直移动：上下拖动调整高度' : '平面移动：拖动折纸在工作台上移动')
        return
      }

      if (start.mode === 'vertical') {
        const requestedDelta = (start.clientY - event.clientY) * VERTICAL_DRAG_SCALE
        const deltaY = clampVerticalDelta(stateRef.current, requestedDelta)

        if (Math.abs(deltaY) < 0.0005) {
          return
        }

        onMovePaper([0, deltaY, 0])
        dragStartRef.current = {
          ...start,
          clientY: start.clientY - deltaY / VERTICAL_DRAG_SCALE,
        }
        onStatus('垂直移动：上下拖动调整高度')
        return
      }

      const point = pointOnWorkbenchPlane(runtime, event)

      if (!point) {
        return
      }

      const delta = point.clone().sub(start.point)

      if (delta.length() < 0.001) {
        return
      }

      onMovePaper([delta.x, 0, delta.z])
      dragStartRef.current = {
        ...start,
        point,
      }
      onStatus('平面移动：拖动折纸在工作台上移动')
      return
    }

    const face = findFace(stateRef.current, start.faceId)

    if (!face) {
      return
    }

    const rawPoint = pointOnFacePlane(runtime, event, face)
    const snap = rawPoint && creaseModeRef.current === 'node' ? snapPointOnFace(runtime, event, face, rawPoint, stateRef.current) : null
    const point = snap?.point ?? rawPoint

    if (!point || lineLength(start.point, point) < 0.04) {
      return
    }

    const extended = extendLineToPolygon(start.point, point, face.polygon)

    if (!extended) {
      return
    }

    const [p1, p2] = extended
    const tutorialStep = tutorialTarget
    const target = createSelectedTarget(stateRef.current, start.faceId, 'stack')
    const angle = tutorialStep?.angle ?? 0
    const side = signedDistanceToLine(point, p1, p2) >= 0 ? 1 : -1
    const targetMode = target?.mode ?? 'single'
    const canUseStack = Boolean(target && target.stackFaceIds.length > 1)

    onDraftFold({
      p1,
      p2,
      angle,
      requestedAngle: angle,
      safeAngle: angle,
      side,
      kind: foldKindFromAngle(angle),
      faceId: start.faceId,
      targetMode,
      targetFaceIds: targetMode === 'stack' ? target?.stackFaceIds : [start.faceId],
      layerCount: targetMode === 'stack' ? target?.stackFaceIds.length ?? 1 : 1,
      canUseStack,
    })

    if (snap?.snapped || start.snapped) {
      onStatus('已吸附节点/折痕，松开后调角度')
    }
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current
    const runtime = runtimeRef.current

    if (!start) {
      return
    }

    dragStartRef.current = null

    if (runtime) {
      runtime.controls.enabled = activeToolRef.current === 'view'
      setGridOpacity(runtime.grid, 0)
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (start.kind === 'move') {
      onStatus(start.mode === 'vertical' ? '已调整折纸高度' : '已移动折纸位置')
      return
    }

    const face = findFace(stateRef.current, start.faceId)
    const rawPoint = face && runtime ? pointOnFacePlane(runtime, event, face) : null
    const snap = rawPoint && face && runtime && creaseModeRef.current === 'node'
      ? snapPointOnFace(runtime, event, face, rawPoint, stateRef.current)
      : null
    const point = snap?.point ?? rawPoint

    if (!point || lineLength(start.point, point) < 0.08) {
      onDraftFold(null)
      onStatus(creaseModeRef.current === 'node' ? '从节点或纸面拖出一条折痕' : '在纸面上拖出一条折痕')
      return
    }

    onToolChange('fold')
    onStatus('折痕已画好：调角度后确认')
  }

  return (
    <div
      ref={containerRef}
      className={`origami-canvas tool-${activeTool}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  )
}
