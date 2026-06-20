import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Film,
  FoldHorizontal,
  FolderOpen,
  Hand,
  Home,
  MousePointer2,
  Move,
  PenLine,
  Play,
  Redo2,
  RotateCcw,
  Save,
  SearchCheck,
  Sparkles,
  Square,
  TriangleAlert,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { OrigamiCanvas } from './components/OrigamiCanvas'
import { paperPresets } from './data/papers'
import { tutorials } from './data/tutorials'
import type {
  DraftFold,
  FoldOperation,
  FoldTargetMode,
  HingeAdjustmentDraft,
  HingeAdjustmentOperation,
  HingeMovingSide,
  InteractionTool,
  MoveMode,
  PaperState,
  SelectedTarget,
  TutorialStep,
  Vec3,
} from './model/origami'
import {
  applyHingeAdjustmentToState,
  applyFoldToState,
  clonePaperState,
  createId,
  createInitialPaperState,
  createSelectedTarget,
  describeFold,
  describeFoldStatus,
  findHinge,
  foldKindFromAngle,
  normalizeAngle,
  resolveSafeHingeAdjustmentAngle,
  resolveSafeFoldAngle,
  translatePaperState,
} from './model/origami'
import './App.css'

type Mode = 'free' | 'tutorial'
type CreaseMode = 'free' | 'node'
type PaperCategory = 'regular' | 'special'

const paperCategoryLabels: Record<PaperCategory, string> = {
  regular: '普通',
  special: '特殊',
}

type FoldHistoryEntry = {
  kind: 'fold'
  operation: FoldOperation
  state: PaperState
}

type HingeAdjustmentHistoryEntry = {
  kind: 'hingeAdjustment'
  operation: HingeAdjustmentOperation
  state: PaperState
}

type HistoryEntry = FoldHistoryEntry | HingeAdjustmentHistoryEntry

type OrigamiSaveSlot = {
  id: string
  name: string
  savedAt: number
  paperId: string
  paperCategory: PaperCategory
  mode: Mode
  tutorialId: string
  stepIndex: number
  tutorialCollapsed: boolean
  paperState: PaperState
  history: HistoryEntry[]
  redoStack: HistoryEntry[]
}

type ReplayPlayback = {
  paperState: PaperState
  entryIndex: number
  total: number
  progress: number
  label: string
}

const SAVE_STORAGE_KEY = 'origami-playground:saves:v1'
const MAX_SAVE_SLOTS = 8
const REPLAY_ENTRY_DURATION = 920
const REPLAY_STEP_PAUSE = 140

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPaperStateLike(value: unknown): value is PaperState {
  if (!isRecord(value)) {
    return false
  }

  return (
    Array.isArray(value.faces) &&
    Array.isArray(value.hinges) &&
    typeof value.nextFaceId === 'number' &&
    typeof value.nextHingeId === 'number' &&
    typeof value.revision === 'number'
  )
}

function isHistoryEntryLike(value: unknown): value is HistoryEntry {
  if (!isRecord(value) || !isRecord(value.operation) || !isPaperStateLike(value.state)) {
    return false
  }

  return value.kind === 'fold' || value.kind === 'hingeAdjustment'
}

function cloneHistoryEntry(entry: HistoryEntry): HistoryEntry {
  if (entry.kind === 'fold') {
    return {
      kind: 'fold',
      operation: {
        ...entry.operation,
        p1: { ...entry.operation.p1 },
        p2: { ...entry.operation.p2 },
      },
      state: clonePaperState(entry.state),
    }
  }

  return {
    kind: 'hingeAdjustment',
    operation: { ...entry.operation },
    state: clonePaperState(entry.state),
  }
}

function cloneHistory(entries: HistoryEntry[]) {
  return entries.map(cloneHistoryEntry)
}

function loadSaveSlots(): OrigamiSaveSlot[] {
  if (typeof window === 'undefined') {
    return []
  }

  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY)

    if (!raw) {
      return []
    }

    const parsed: unknown = JSON.parse(raw)

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.flatMap((slot): OrigamiSaveSlot[] => {
      if (
        !isRecord(slot) ||
        typeof slot.id !== 'string' ||
        typeof slot.name !== 'string' ||
        typeof slot.savedAt !== 'number' ||
        typeof slot.paperId !== 'string' ||
        !isPaperStateLike(slot.paperState) ||
        !Array.isArray(slot.history)
      ) {
        return []
      }

      const history = slot.history.filter(isHistoryEntryLike).map(cloneHistoryEntry)
      const redoStack = Array.isArray(slot.redoStack) ? slot.redoStack.filter(isHistoryEntryLike).map(cloneHistoryEntry) : []
      const paperCategory = slot.paperCategory === 'special' ? 'special' : 'regular'
      const mode = slot.mode === 'tutorial' ? 'tutorial' : 'free'

      return [
        {
          id: slot.id,
          name: slot.name,
          savedAt: slot.savedAt,
          paperId: slot.paperId,
          paperCategory,
          mode,
          tutorialId: typeof slot.tutorialId === 'string' ? slot.tutorialId : tutorials[0].id,
          stepIndex: typeof slot.stepIndex === 'number' ? slot.stepIndex : 0,
          tutorialCollapsed: Boolean(slot.tutorialCollapsed),
          paperState: clonePaperState(slot.paperState),
          history,
          redoStack,
        },
      ]
    })
  } catch {
    return []
  }
}

function persistSaveSlots(slots: OrigamiSaveSlot[]) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(slots))
}

function formatSaveTime(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

function easeInOutCubic(progress: number) {
  return progress < 0.5 ? 4 * progress * progress * progress : 1 - (-2 * progress + 2) ** 3 / 2
}

function replayLabel(entry: HistoryEntry, index: number) {
  return entry.kind === 'fold' ? `${index + 1}. ${entry.operation.label}` : `${index + 1}. 调整折痕`
}

function stateForReplayEntry(baseState: PaperState, entry: HistoryEntry, progress: number) {
  if (entry.kind === 'fold') {
    const operation = entry.operation
    const angle = operation.angle * progress
    const result = applyFoldToState(baseState, {
      p1: operation.p1,
      p2: operation.p2,
      angle,
      operationId: operation.id,
      requestedAngle: angle,
      safeAngle: angle,
      side: operation.side,
      kind: foldKindFromAngle(angle),
      faceId: operation.faceId,
      targetMode: operation.targetMode,
      layerCount: operation.layerCount,
      canUseStack: (operation.layerCount ?? 1) > 1,
      blocked: false,
    })

    return result.state
  }

  const operation = entry.operation
  const toAngle = operation.fromAngle + (operation.toAngle - operation.fromAngle) * progress
  const result = applyHingeAdjustmentToState(baseState, {
    hingeId: operation.hingeId,
    ownerFoldId: operation.ownerFoldId,
    fromAngle: operation.fromAngle,
    toAngle,
    requestedAngle: toAngle,
    safeAngle: toAngle,
    movingSide: operation.movingSide,
    blocked: false,
  })

  return result.state
}

function stepMatchScore(draft: DraftFold, target: TutorialStep) {
  const draftAngle = Math.atan2(draft.p2.y - draft.p1.y, draft.p2.x - draft.p1.x)
  const targetAngle = Math.atan2(target.p2.y - target.p1.y, target.p2.x - target.p1.x)
  const angleDelta = Math.abs(Math.sin(draftAngle - targetAngle))
  const draftMid = {
    x: (draft.p1.x + draft.p2.x) / 2,
    y: (draft.p1.y + draft.p2.y) / 2,
  }
  const targetMid = {
    x: (target.p1.x + target.p2.x) / 2,
    y: (target.p1.y + target.p2.y) / 2,
  }
  const midDelta = Math.hypot(draftMid.x - targetMid.x, draftMid.y - targetMid.y)

  return angleDelta + midDelta
}

function formatAngle(angle: number) {
  return `${Math.round(angle)}°`
}

const ANGLE_MIN = -180
const ANGLE_MAX = 180
const ANGLE_SNAP_STEP = 10
const ANGLE_TICKS = [-180, -150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180]

function clampAngle(angle: number) {
  return Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, Math.round(angle)))
}

function snapAngle(angle: number) {
  return clampAngle(Math.round(angle / ANGLE_SNAP_STEP) * ANGLE_SNAP_STEP)
}

function draftLabel(draft: DraftFold) {
  if (draft.blocked) {
    return '已停在安全角度'
  }

  if (Math.abs(draft.angle) < 1) {
    return '压线 / 未折'
  }

  return draft.kind === 'mountain' ? '山折预览' : '谷折预览'
}

function topFaceId(state: PaperState) {
  if (state.faces.length === 0) {
    return undefined
  }

  return [...state.faces].sort((a, b) => b.layerOrder - a.layerOrder)[0].id
}

function App() {
  const initialPaperState = useMemo(() => createInitialPaperState(), [])
  const [mode, setMode] = useState<Mode>('free')
  const [paperId, setPaperId] = useState(paperPresets[0].id)
  const [paperCategory, setPaperCategory] = useState<PaperCategory>('regular')
  const [paperState, setPaperState] = useState<PaperState>(() => clonePaperState(initialPaperState))
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([])
  const [draftFold, setDraftFold] = useState<DraftFold | null>(null)
  const [hingeAdjustmentDraft, setHingeAdjustmentDraft] = useState<HingeAdjustmentDraft | null>(null)
  const [selectedHingeId, setSelectedHingeId] = useState<string | null>(null)
  const [editingHistoryIndex, setEditingHistoryIndex] = useState<number | null>(null)
  const [selectedTarget, setSelectedTarget] = useState<SelectedTarget | null>(() =>
    createSelectedTarget(initialPaperState, 'face-0', 'single'),
  )
  const [foldTargetMode, setFoldTargetMode] = useState<FoldTargetMode>('single')
  const [tutorialId, setTutorialId] = useState(tutorials[0].id)
  const [stepIndex, setStepIndex] = useState(0)
  const [status, setStatus] = useState('节点模式：从高亮点或折痕附近拖出折痕')
  const [activeTool, setActiveTool] = useState<InteractionTool>('crease')
  const [moveMode, setMoveMode] = useState<MoveMode>('plane')
  const [creaseMode, setCreaseMode] = useState<CreaseMode>('node')
  const [tutorialCollapsed, setTutorialCollapsed] = useState(false)
  const [viewResetKey, setViewResetKey] = useState(0)
  const [saveSlots, setSaveSlots] = useState<OrigamiSaveSlot[]>(loadSaveSlots)
  const [savePanelOpen, setSavePanelOpen] = useState(false)
  const [replayPlayback, setReplayPlayback] = useState<ReplayPlayback | null>(null)
  const replayFrameRef = useRef<number | null>(null)
  const replayPauseRef = useRef<number | null>(null)
  const replayTokenRef = useRef(0)

  const selectedPaper = useMemo(() => {
    return paperPresets.find((paper) => paper.id === paperId) ?? paperPresets[0]
  }, [paperId])

  const visiblePaperPresets = useMemo(() => {
    return paperPresets.filter((paper) => paper.category === paperCategory)
  }, [paperCategory])

  const selectedTutorial = useMemo(() => {
    return tutorials.find((tutorial) => tutorial.id === tutorialId) ?? tutorials[0]
  }, [tutorialId])

  const visibleHistory = useMemo(
    () =>
      history.flatMap((entry, historyIndex) =>
        entry.kind === 'fold'
          ? [
              {
                entry,
                historyIndex,
              },
            ]
          : [],
      ),
    [history],
  )
  const adjustedFoldAngles = useMemo(() => {
    const adjustments = new Map<string, HingeAdjustmentOperation>()

    history.forEach((entry) => {
      if (entry.kind === 'hingeAdjustment') {
        adjustments.set(entry.operation.ownerFoldId, entry.operation)
      }
    })

    return adjustments
  }, [history])
  const folds = useMemo(() => visibleHistory.map(({ entry }) => entry.operation), [visibleHistory])
  const currentStep = mode === 'tutorial' ? selectedTutorial.steps[stepIndex] : null
  const tutorialComplete = mode === 'tutorial' && stepIndex >= selectedTutorial.steps.length - 1
  const foldStatus = useMemo(() => describeFoldStatus(paperState, draftFold), [draftFold, paperState])
  const isReplaying = replayPlayback !== null
  const displayedPaperState = replayPlayback?.paperState ?? paperState
  const replayOverallProgress = replayPlayback
    ? Math.min(1, (replayPlayback.entryIndex + replayPlayback.progress) / Math.max(1, replayPlayback.total))
    : 0

  function stateBeforeHistory(index: number) {
    if (index <= 0) {
      return clonePaperState(initialPaperState)
    }

    return clonePaperState(history[index - 1].state)
  }

  function draftFromOperation(operation: FoldOperation): DraftFold {
    return {
      p1: operation.p1,
      p2: operation.p2,
      angle: operation.angle,
      operationId: operation.id,
      requestedAngle: operation.angle,
      safeAngle: operation.angle,
      side: operation.side,
      kind: operation.kind,
      faceId: operation.faceId,
      targetMode: operation.targetMode ?? 'single',
      layerCount: operation.layerCount ?? 1,
      canUseStack: (operation.layerCount ?? 1) > 1,
      blocked: false,
    }
  }

  function saveSlotsSafely(nextSlots: OrigamiSaveSlot[]) {
    try {
      persistSaveSlots(nextSlots)
      setSaveSlots(nextSlots)
      return true
    } catch {
      setStatus('存档失败：浏览器本地空间不可用')
      return false
    }
  }

  function clearReplayTimers() {
    if (replayFrameRef.current !== null) {
      window.cancelAnimationFrame(replayFrameRef.current)
      replayFrameRef.current = null
    }

    if (replayPauseRef.current !== null) {
      window.clearTimeout(replayPauseRef.current)
      replayPauseRef.current = null
    }
  }

  function stopReplay(nextStatus = '已停止动作重演') {
    replayTokenRef.current += 1
    clearReplayTimers()
    setReplayPlayback(null)
    setStatus(nextStatus)
  }

  function handleSaveArchive() {
    const now = Date.now()
    const visibleFoldCount = history.filter((entry) => entry.kind === 'fold').length
    const slot: OrigamiSaveSlot = {
      id: createId('save'),
      name: `存档 ${formatSaveTime(now)}`,
      savedAt: now,
      paperId,
      paperCategory,
      mode,
      tutorialId,
      stepIndex,
      tutorialCollapsed,
      paperState: clonePaperState(paperState),
      history: cloneHistory(history),
      redoStack: cloneHistory(redoStack),
    }
    const nextSlots = [slot, ...saveSlots].slice(0, MAX_SAVE_SLOTS)

    if (!saveSlotsSafely(nextSlots)) {
      return
    }

    setSavePanelOpen(true)
    setStatus(`已保存存档：${visibleFoldCount} 个折叠动作`)
  }

  function handleLoadArchive(slot: OrigamiSaveSlot) {
    stopReplay('正在载入存档')

    const nextPaper = paperPresets.find((paper) => paper.id === slot.paperId) ?? paperPresets[0]
    const nextTutorial = tutorials.find((tutorial) => tutorial.id === slot.tutorialId) ?? tutorials[0]
    const nextState = clonePaperState(slot.paperState)
    const nextHistory = cloneHistory(slot.history)
    const nextRedoStack = cloneHistory(slot.redoStack)
    const nextStepIndex = Math.max(0, Math.min(slot.stepIndex, nextTutorial.steps.length - 1))

    setPaperId(nextPaper.id)
    setPaperCategory(nextPaper.category)
    setMode(slot.mode)
    setTutorialId(nextTutorial.id)
    setStepIndex(nextStepIndex)
    setTutorialCollapsed(slot.tutorialCollapsed)
    setPaperState(nextState)
    setHistory(nextHistory)
    setRedoStack(nextRedoStack)
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    handleSelectTarget(createSelectedTarget(nextState, topFaceId(nextState), 'stack'))
    setSavePanelOpen(false)
    setStatus(`已载入：${slot.name}`)
  }

  function handleDeleteArchive(slotId: string) {
    const nextSlots = saveSlots.filter((slot) => slot.id !== slotId)

    if (!saveSlotsSafely(nextSlots)) {
      return
    }

    setStatus('已删除该存档')
  }

  function startReplay() {
    if (history.length === 0) {
      setStatus('还没有折叠动作可以重演')
      return
    }

    const historySnapshot = cloneHistory(history)
    const token = replayTokenRef.current + 1

    replayTokenRef.current = token
    clearReplayTimers()
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    setSavePanelOpen(false)
    setStatus('正在重演折叠过程')

    const runEntry = (entryIndex: number) => {
      if (replayTokenRef.current !== token) {
        return
      }

      if (entryIndex >= historySnapshot.length) {
        const finalState = clonePaperState(historySnapshot[historySnapshot.length - 1].state)

        setReplayPlayback({
          paperState: finalState,
          entryIndex: historySnapshot.length,
          total: historySnapshot.length,
          progress: 1,
          label: '重演完成',
        })
        replayPauseRef.current = window.setTimeout(() => {
          if (replayTokenRef.current !== token) {
            return
          }

          setReplayPlayback(null)
          setStatus('动作重演完成')
        }, 620)
        return
      }

      const entry = historySnapshot[entryIndex]
      const baseState =
        entryIndex === 0 ? clonePaperState(initialPaperState) : clonePaperState(historySnapshot[entryIndex - 1].state)
      const startedAt = performance.now()

      const frame = (now: number) => {
        if (replayTokenRef.current !== token) {
          return
        }

        const rawProgress = Math.min(1, (now - startedAt) / REPLAY_ENTRY_DURATION)
        const easedProgress = easeInOutCubic(rawProgress)
        const paperStateForFrame =
          rawProgress >= 1 ? clonePaperState(entry.state) : stateForReplayEntry(baseState, entry, easedProgress)

        setReplayPlayback({
          paperState: paperStateForFrame,
          entryIndex,
          total: historySnapshot.length,
          progress: rawProgress,
          label: replayLabel(entry, entryIndex),
        })

        if (rawProgress < 1) {
          replayFrameRef.current = window.requestAnimationFrame(frame)
          return
        }

        replayPauseRef.current = window.setTimeout(() => runEntry(entryIndex + 1), REPLAY_STEP_PAUSE)
      }

      setReplayPlayback({
        paperState: baseState,
        entryIndex,
        total: historySnapshot.length,
        progress: 0,
        label: replayLabel(entry, entryIndex),
      })
      replayFrameRef.current = window.requestAnimationFrame(frame)
    }

    runEntry(0)
  }

  useEffect(() => {
    return () => {
      if (replayFrameRef.current !== null) {
        window.cancelAnimationFrame(replayFrameRef.current)
      }

      if (replayPauseRef.current !== null) {
        window.clearTimeout(replayPauseRef.current)
      }
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target

      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        return
      }

      const key = event.key.toLowerCase()

      if (isReplaying) {
        if (key === 'escape') {
          replayTokenRef.current += 1
          clearReplayTimers()
          setReplayPlayback(null)
          setStatus('已停止动作重演')
        }

        return
      }

      const clearHingeSelection = () => {
        setSelectedHingeId(null)
        setHingeAdjustmentDraft(null)
      }

      if (key === 'escape') {
        setDraftFold(null)
        setSelectedHingeId(null)
        setHingeAdjustmentDraft(null)
        setActiveTool('crease')
        setStatus('已取消当前折痕')
        return
      }

      if (key === 'c') {
        clearHingeSelection()
        setActiveTool('crease')
        setStatus(creaseMode === 'node' ? '节点模式：从高亮点或折痕附近拖出折痕' : '折痕工具：在选中的纸面拖出一条折痕')
      } else if (key === 'f') {
        clearHingeSelection()
        setActiveTool('fold')
        setStatus('折叠工具：调角度或先画折痕')
      } else if (key === 'v') {
        clearHingeSelection()
        setActiveTool('view')
        setStatus('视角工具：拖动画布旋转查看层次')
      } else if (key === 's') {
        setActiveTool('select')
        setStatus('选择工具：点击纸面或重叠纸叠')
      } else if (key === 'm') {
        clearHingeSelection()
        setActiveTool('move')
        setStatus(moveMode === 'vertical' ? '垂直移动：上下拖动调整高度' : '拖动工具：拖动画布中的折纸位置')
      } else if (key === 'n') {
        clearHingeSelection()
        setActiveTool('crease')
        setCreaseMode((current) => {
          const next = current === 'node' ? 'free' : 'node'
          setStatus(next === 'node' ? '节点模式：靠近角点、折痕和交点会自动吸附' : '自由折痕：不吸附节点')

          return next
        })
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [creaseMode, isReplaying, moveMode])

  function enrichDraft(nextDraft: DraftFold) {
    const requestedAngle = nextDraft.requestedAngle ?? nextDraft.angle
    const safeAngle = resolveSafeFoldAngle(paperState, nextDraft, requestedAngle)
    const safeDraft = {
      ...nextDraft,
      angle: safeAngle.angle,
      requestedAngle,
      safeAngle: safeAngle.angle,
      kind: foldKindFromAngle(safeAngle.angle),
      blocked: safeAngle.blocked,
    }
    const result = applyFoldToState(paperState, safeDraft)

    return {
      ...safeDraft,
      targetMode: result.targetMode,
      layerCount: result.layerCount,
      blocked: safeDraft.blocked || result.blocked,
    }
  }

  function enrichHingeDraft(nextDraft: HingeAdjustmentDraft) {
    const requestedAngle = nextDraft.requestedAngle ?? nextDraft.toAngle
    const safeAngle = resolveSafeHingeAdjustmentAngle(paperState, nextDraft, requestedAngle)
    const safeDraft = {
      ...nextDraft,
      toAngle: safeAngle.angle,
      requestedAngle,
      safeAngle: safeAngle.angle,
      blocked: safeAngle.blocked,
    }
    const result = applyHingeAdjustmentToState(paperState, safeDraft)

    return {
      ...safeDraft,
      ownerFoldId: result.ownerFoldId,
      movingFaceIds: result.movingFaceIds,
      blocked: safeDraft.blocked || result.blocked,
    }
  }

  function draftFromHinge(hingeId: string, movingSide: HingeMovingSide = 'faceB') {
    const hinge = findHinge(paperState, hingeId)

    if (!hinge) {
      return null
    }

    return enrichHingeDraft({
      hingeId: hinge.id,
      ownerFoldId: hinge.foldId,
      fromAngle: normalizeAngle(hinge.angle),
      toAngle: normalizeAngle(hinge.angle),
      requestedAngle: normalizeAngle(hinge.angle),
      safeAngle: normalizeAngle(hinge.angle),
      movingSide,
      blocked: false,
    })
  }

  function handleDraftChange(nextDraft: DraftFold | null) {
    if (!nextDraft) {
      setDraftFold(null)
      return
    }

    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setDraftFold(enrichDraft(nextDraft))
  }

  function selectTool(tool: InteractionTool) {
    setActiveTool(tool)

    if (tool !== 'select') {
      setSelectedHingeId(null)
      setHingeAdjustmentDraft(null)
    }

    if (tool === 'crease') {
      setStatus(creaseMode === 'node' ? '节点模式：从高亮点或折痕附近拖出折痕' : '折痕工具：在选中的纸面拖出一条折痕')
    } else if (tool === 'fold') {
      setStatus(draftFold ? '折叠工具：调角度后确认' : '折叠工具：先画一条折痕')
    } else if (tool === 'view') {
      setStatus('视角工具：拖动画布旋转查看层次')
    } else if (tool === 'move') {
      setStatus(moveMode === 'vertical' ? '垂直移动：上下拖动调整高度' : '拖动工具：拖动画布中的折纸位置')
    } else {
      setStatus('选择工具：点击纸面或重叠纸叠')
    }
  }

  function handleMoveModeChange(nextMode: MoveMode) {
    setMoveMode(nextMode)

    if (activeTool === 'move') {
      setStatus(nextMode === 'vertical' ? '垂直移动：上下拖动调整高度' : '平面移动：拖动折纸在工作台上移动')
    }
  }

  function handleCreaseModeChange(nextMode: CreaseMode) {
    setCreaseMode(nextMode)
    setActiveTool('crease')
    setStatus(nextMode === 'node' ? '节点模式：靠近角点、折痕和交点会自动吸附' : '自由折痕：不吸附节点')
  }

  function handleMovePaper(delta: Vec3) {
    setPaperState((current) => translatePaperState(current, delta))
  }

  function handleSelectTarget(target: SelectedTarget | null) {
    if (!target) {
      setSelectedTarget(null)
      setFoldTargetMode('single')
      return
    }

    if (target.stackFaceIds.length > 1) {
      setFoldTargetMode('stack')
      setSelectedTarget({
        ...target,
        mode: 'stack',
        layerCount: target.stackFaceIds.length,
      })
      return
    }

    setFoldTargetMode('single')
    setSelectedTarget({
      ...target,
      mode: 'single',
      layerCount: 1,
    })
  }

  function handleSelectHinge(hingeId: string | null) {
    setSelectedHingeId(hingeId)

    if (!hingeId) {
      setHingeAdjustmentDraft(null)
      return
    }

    const nextDraft = draftFromHinge(hingeId, hingeAdjustmentDraft?.movingSide ?? 'faceB')

    if (!nextDraft) {
      setHingeAdjustmentDraft(null)
      return
    }

    setDraftFold(null)
    setEditingHistoryIndex(null)
    setHingeAdjustmentDraft(nextDraft)
    setActiveTool('select')
    setStatus('已选中折痕：拖动滑杆调整这个铰链角度')
  }

  function handleFoldTargetModeChange(nextMode: FoldTargetMode) {
    setFoldTargetMode(nextMode)
    setSelectedTarget((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        mode: nextMode,
        layerCount: nextMode === 'stack' ? current.stackFaceIds.length : 1,
      }
    })
    setDraftFold((current) => {
      if (!current) {
        return current
      }

      return enrichDraft({
        ...current,
        targetMode: nextMode,
        layerCount: nextMode === 'stack' ? selectedTarget?.stackFaceIds.length ?? 1 : 1,
      })
    })
    setStatus(nextMode === 'stack' ? '将整叠一起折' : '只折当前最上层纸面')
  }

  function commitFold(draft: DraftFold, label: string, source: FoldOperation['source']) {
    const operationId = draft.operationId ?? createId(source === 'tutorial' ? 'step' : 'fold')
    const readyDraft = enrichDraft({
      ...draft,
      operationId,
    })

    if (readyDraft.blocked) {
      setDraftFold(readyDraft)
      setStatus('这里会穿插，不能确认这个角度')
      return false
    }

    const result = applyFoldToState(paperState, readyDraft)

    if (result.blocked) {
      setDraftFold({
        ...readyDraft,
        blocked: true,
      })
      setStatus('这里会穿插，不能确认这个角度')
      return false
    }

    const operation: FoldOperation = {
      ...readyDraft,
      id: operationId,
      label,
      source,
      angle: normalizeAngle(readyDraft.angle),
      kind: foldKindFromAngle(readyDraft.angle),
      targetMode: result.targetMode,
      layerCount: result.layerCount,
      blocked: false,
    }
    const nextState = result.state
    const nextSelectedFaceId = result.movingFaceIds[result.movingFaceIds.length - 1] ?? topFaceId(nextState)
    const nextSelectedTarget = createSelectedTarget(nextState, nextSelectedFaceId, 'stack')

    setPaperState(nextState)
    setHistory((current) => [
      ...current,
      {
        kind: 'fold',
        operation,
        state: clonePaperState(nextState),
      },
    ])
    setRedoStack([])
    setDraftFold(null)
    handleSelectTarget(nextSelectedTarget)

    return true
  }

  function replaceHistoryFold() {
    if (editingHistoryIndex === null || !draftFold) {
      return
    }

    const original = history[editingHistoryIndex]

    if (!original || original.kind !== 'fold') {
      return
    }

    const readyDraft = enrichDraft({
      ...draftFold,
      operationId: original.operation.id,
    })

    if (readyDraft.blocked) {
      setDraftFold(readyDraft)
      setStatus('这里会穿插，不能确认这个角度')
      return
    }

    const result = applyFoldToState(paperState, readyDraft)

    if (result.blocked) {
      setDraftFold({
        ...readyDraft,
        blocked: true,
      })
      setStatus('这里会穿插，不能确认这个角度')
      return
    }

    const operation: FoldOperation = {
      ...readyDraft,
      id: original.operation.id,
      label: original.operation.label,
      source: original.operation.source,
      angle: normalizeAngle(readyDraft.angle),
      kind: foldKindFromAngle(readyDraft.angle),
      targetMode: result.targetMode,
      layerCount: result.layerCount,
      blocked: false,
    }
    const nextState = result.state
    const nextSelectedFaceId = result.movingFaceIds[result.movingFaceIds.length - 1] ?? topFaceId(nextState)
    const keptHistory = history.slice(0, editingHistoryIndex)
    const removedHistory = history.slice(editingHistoryIndex + 1)

    setHistory([
      ...keptHistory,
      {
        kind: 'fold',
        operation,
        state: clonePaperState(nextState),
      },
    ])
    setRedoStack([])
    setPaperState(nextState)
    setDraftFold(null)
    setEditingHistoryIndex(null)
    handleSelectTarget(createSelectedTarget(nextState, nextSelectedFaceId, 'stack'))
    setActiveTool('crease')
    setStatus(removedHistory.length > 0 ? '已调整该步，并删除后续步骤' : '已调整该步')
  }

  function cancelDraft() {
    setDraftFold(null)

    if (editingHistoryIndex !== null) {
      const latestState =
        history.length > 0 ? clonePaperState(history[history.length - 1].state) : clonePaperState(initialPaperState)

      setPaperState(latestState)
      handleSelectTarget(createSelectedTarget(latestState, topFaceId(latestState), 'stack'))
      setEditingHistoryIndex(null)
      setActiveTool('crease')
      setStatus('已取消历史调整')
      return
    }

    setStatus('已取消当前折痕')
  }

  function handleApplyDraft() {
    if (!draftFold) {
      return
    }

    const snappedStep = currentStep && stepMatchScore(draftFold, currentStep) < 0.42 ? currentStep : null
    const tutorialMode = snappedStep?.target === 'visibleStack' ? 'stack' : draftFold.targetMode
    const nextDraft: DraftFold = {
      ...draftFold,
      p1: snappedStep ? snappedStep.p1 : draftFold.p1,
      p2: snappedStep ? snappedStep.p2 : draftFold.p2,
      angle: snappedStep ? snappedStep.angle : normalizeAngle(draftFold.angle),
      requestedAngle: snappedStep ? snappedStep.angle : draftFold.requestedAngle ?? draftFold.angle,
      kind: snappedStep ? snappedStep.kind : foldKindFromAngle(draftFold.angle),
      targetMode: tutorialMode,
    }
    const label = snappedStep ? snappedStep.title : `自由折 ${visibleHistory.length + 1}`
    const source = snappedStep ? 'tutorial' : 'free'
    const committed = commitFold(nextDraft, label, source)

    if (!committed) {
      return
    }

    setActiveTool('crease')

    if (snappedStep) {
      setStatus('已吸附到教程折痕')
      setStepIndex((index) => Math.min(index + 1, selectedTutorial.steps.length - 1))
      return
    }

    setStatus((nextDraft.targetMode === 'stack' ? '已加入整叠折叠历史' : '已加入折叠历史'))
  }

  function handlePlayStep() {
    const step = selectedTutorial.steps[stepIndex]

    if (!step) {
      return
    }

    const faceId = selectedTarget?.faceId ?? topFaceId(paperState)

    if (!faceId) {
      return
    }

    const targetMode = step.target === 'visibleStack' ? 'stack' : 'single'
    const draft: DraftFold = {
      p1: step.p1,
      p2: step.p2,
      angle: step.angle,
      requestedAngle: step.angle,
      side: 1,
      kind: step.kind,
      faceId,
      targetMode,
      layerCount: targetMode === 'stack' ? selectedTarget?.stackFaceIds.length ?? 1 : 1,
      canUseStack: Boolean(selectedTarget && selectedTarget.stackFaceIds.length > 1),
    }
    const committed = commitFold(draft, step.title, 'tutorial')

    if (!committed) {
      return
    }

    setMode('tutorial')
    setActiveTool('crease')
    setStatus(`演示：${step.title}`)
    setStepIndex((index) => Math.min(index + 1, selectedTutorial.steps.length - 1))
  }

  function handleUndo() {
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    setHistory((current) => {
      if (current.length === 0) {
        return current
      }

      const next = current.slice(0, -1)
      const undone = current[current.length - 1]
      const previousState = next.length > 0 ? clonePaperState(next[next.length - 1].state) : clonePaperState(initialPaperState)

      setRedoStack((stack) => [undone, ...stack])
      setPaperState(previousState)
      handleSelectTarget(createSelectedTarget(previousState, topFaceId(previousState), 'stack'))
      setStatus('已撤销一步')

      return next
    })
  }

  function handleRedo() {
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    setRedoStack((stack) => {
      if (stack.length === 0) {
        return stack
      }

      const [restored, ...rest] = stack
      const restoredState = clonePaperState(restored.state)

      setHistory((current) => [...current, restored])
      setPaperState(restoredState)
      handleSelectTarget(createSelectedTarget(restoredState, topFaceId(restoredState), 'stack'))
      setStatus('已重做一步')

      return rest
    })
  }

  function handleReset() {
    const nextState = createInitialPaperState()

    setPaperState(nextState)
    setHistory([])
    setRedoStack([])
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    setStepIndex(0)
    handleSelectTarget(createSelectedTarget(nextState, 'face-0', 'single'))
    setStatus('纸张已摊平')
  }

  function handleHistoryJump(index: number) {
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(index)

    const baseState = stateBeforeHistory(index)
    const entry = history[index]

    if (!entry || entry.kind !== 'fold') {
      return
    }

    const operation = entry.operation

    setPaperState(baseState)
    setDraftFold(draftFromOperation(operation))
    handleSelectTarget(createSelectedTarget(baseState, operation.faceId ?? topFaceId(baseState), operation.targetMode ?? 'single'))
    setActiveTool('fold')
    setStatus(`正在调整第 ${index + 1} 步；应用后会重新生成这一步`)
  }

  function handlePaperChange(nextPaperId: string) {
    setPaperId(nextPaperId)
    setStatus('已换纸张，折叠形状保留')
  }

  function handleTutorialChange(nextTutorialId: string) {
    setTutorialId(nextTutorialId)
    setStepIndex(0)
    setMode('tutorial')
    setActiveTool('crease')
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    setStatus('跟着蓝色虚线折')
  }

  function handleModeChange(nextMode: Mode) {
    setMode(nextMode)
    setActiveTool('crease')
    setDraftFold(null)
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setEditingHistoryIndex(null)
    setStatus(nextMode === 'free' ? '自由折：拖动画出折痕' : '教程：跟着蓝色虚线折')
  }

  function updateDraftAngle(angle: number) {
    setDraftFold((current) => {
      if (!current) {
        return current
      }

      const nextAngle = clampAngle(angle)
      const next = enrichDraft({
        ...current,
        angle: nextAngle,
        requestedAngle: nextAngle,
        kind: foldKindFromAngle(nextAngle),
      })

      setStatus(next.blocked ? '这里会穿插，已停在最大可折角度' : '拖动圆弧或滑杆调整角度')

      return next
    })
  }

  function updateHingeAdjustmentAngle(angle: number) {
    setHingeAdjustmentDraft((current) => {
      if (!current) {
        return current
      }

      const nextAngle = clampAngle(angle)
      const next = enrichHingeDraft({
        ...current,
        toAngle: nextAngle,
        requestedAngle: nextAngle,
      })

      setStatus(next.blocked ? '这里会穿插，已停在最大可调角度' : '正在调整选中折痕的铰链角度')

      return next
    })
  }

  function flipDraftSide() {
    setDraftFold((current) => {
      if (!current) {
        return current
      }

      return enrichDraft({
        ...current,
        side: current.side === 1 ? -1 : 1,
      })
    })
    setStatus('已切换折叠侧')
  }

  function updateDraftAngleFromSlider(angle: number) {
    updateDraftAngle(snapAngle(angle))
  }

  function flipHingeAdjustmentSide() {
    setHingeAdjustmentDraft((current) => {
      if (!current) {
        return current
      }

      return enrichHingeDraft({
        ...current,
        movingSide: current.movingSide === 'faceA' ? 'faceB' : 'faceA',
      })
    })
    setStatus('已切换折痕调整侧')
  }

  function updateHingeAdjustmentAngleFromSlider(angle: number) {
    updateHingeAdjustmentAngle(snapAngle(angle))
  }

  function updateDraftAngleFromInput(value: string) {
    if (value.trim() === '') {
      return
    }

    const angle = Number(value)

    if (!Number.isFinite(angle)) {
      return
    }

    updateDraftAngle(angle)
  }

  function updateHingeAdjustmentAngleFromInput(value: string) {
    if (value.trim() === '') {
      return
    }

    const angle = Number(value)

    if (!Number.isFinite(angle)) {
      return
    }

    updateHingeAdjustmentAngle(angle)
  }

  function cancelHingeAdjustment() {
    setSelectedHingeId(null)
    setHingeAdjustmentDraft(null)
    setStatus('已取消折痕调整')
  }

  function applyHingeAdjustment() {
    if (!hingeAdjustmentDraft) {
      return
    }

    const readyDraft = enrichHingeDraft(hingeAdjustmentDraft)

    if (readyDraft.blocked) {
      setHingeAdjustmentDraft(readyDraft)
      setStatus('这里会穿插，不能应用这个角度')
      return
    }

    const result = applyHingeAdjustmentToState(paperState, readyDraft)

    if (result.blocked) {
      setHingeAdjustmentDraft({
        ...readyDraft,
        blocked: true,
      })
      setStatus('这里会穿插，不能应用这个角度')
      return
    }

    const nextAngle = normalizeAngle(readyDraft.toAngle)
    const operation: HingeAdjustmentOperation = {
      id: createId('adjust'),
      label: '调整折痕',
      hingeId: readyDraft.hingeId,
      ownerFoldId: result.ownerFoldId,
      fromAngle: normalizeAngle(readyDraft.fromAngle),
      toAngle: nextAngle,
      movingSide: readyDraft.movingSide,
      blocked: false,
    }
    const nextState = result.state

    setPaperState(nextState)
    setHistory((current) => [
      ...current,
      {
        kind: 'hingeAdjustment',
        operation,
        state: clonePaperState(nextState),
      },
    ])
    setRedoStack([])
    setHingeAdjustmentDraft({
      ...readyDraft,
      ownerFoldId: result.ownerFoldId,
      fromAngle: nextAngle,
      toAngle: nextAngle,
      requestedAngle: nextAngle,
      safeAngle: nextAngle,
      movingFaceIds: result.movingFaceIds,
      blocked: false,
    })
    setStatus('已应用折痕调整')
  }

  return (
    <main className="app-shell">
      <header className="topbar" aria-label="折纸工具栏">
        <div className="brand-mark" aria-label="Origami Playground">
          <Sparkles size={17} />
          <span>折纸游乐场</span>
        </div>

        <div className="toolbar-group" aria-label="历史工具">
          <button className="icon-button" type="button" onClick={handleUndo} disabled={isReplaying || history.length === 0} title="撤销">
            <Undo2 size={18} />
          </button>
          <button className="icon-button" type="button" onClick={handleRedo} disabled={isReplaying || redoStack.length === 0} title="重做">
            <Redo2 size={18} />
          </button>
          <button className="icon-button" type="button" onClick={handleReset} disabled={isReplaying} title="重置">
            <RotateCcw size={18} />
          </button>
        </div>

        <div className="toolbar-group archive-tools" aria-label="存档和重演">
          <button className="icon-button" type="button" onClick={handleSaveArchive} disabled={isReplaying} title="保存存档">
            <Save size={17} />
          </button>
          <button
            className={`icon-button ${savePanelOpen ? 'active' : ''}`}
            type="button"
            onClick={() => setSavePanelOpen((open) => !open)}
            title="打开存档"
          >
            <FolderOpen size={17} />
          </button>
          <button
            className={`icon-button ${isReplaying ? 'active' : ''}`}
            type="button"
            onClick={isReplaying ? () => stopReplay() : startReplay}
            disabled={!isReplaying && history.length === 0}
            title={isReplaying ? '停止重演' : '动作重演'}
          >
            {isReplaying ? <Square size={15} /> : <Film size={17} />}
          </button>
        </div>

        <div className="mode-switch" aria-label="模式切换">
          <button
            className={mode === 'free' ? 'active' : ''}
            type="button"
            onClick={() => handleModeChange('free')}
            disabled={isReplaying}
          >
            <MousePointer2 size={16} />
            自由折
          </button>
          <button
            className={mode === 'tutorial' ? 'active' : ''}
            type="button"
            onClick={() => handleModeChange('tutorial')}
            disabled={isReplaying}
          >
            <BookOpen size={16} />
            教程
          </button>
        </div>

        <button
          className="view-button"
          type="button"
          onClick={() => setViewResetKey((key) => key + 1)}
          title="视角归位"
        >
          <Home size={17} />
          归位
        </button>

        {savePanelOpen ? (
          <div className="save-popover" aria-label="本地存档">
            <div className="save-popover-head">
              <strong>本地存档</strong>
              <span>{`${saveSlots.length}/${MAX_SAVE_SLOTS}`}</span>
            </div>
            {saveSlots.length === 0 ? (
              <div className="empty-save">还没有存档</div>
            ) : (
              <div className="save-list">
                {saveSlots.map((slot) => {
                  const foldCount = slot.history.filter((entry) => entry.kind === 'fold').length
                  const adjustCount = slot.history.length - foldCount

                  return (
                    <div className="save-row" key={slot.id}>
                      <button type="button" className="save-load" onClick={() => handleLoadArchive(slot)}>
                        <strong>{slot.name}</strong>
                        <span>{`${foldCount} 折 · ${adjustCount} 调整 · ${formatSaveTime(slot.savedAt)}`}</span>
                      </button>
                      <button
                        type="button"
                        className="save-delete"
                        onClick={() => handleDeleteArchive(slot.id)}
                        title="删除存档"
                        aria-label={`删除 ${slot.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ) : null}
      </header>

      <section className={`workspace ${tutorialCollapsed ? 'tutorial-collapsed' : ''}`} aria-label="折纸工作台">
        <aside className="paper-tray" aria-label="纸张托盘">
          <div className="paper-tray-head">
            <div className="rail-label">纸张</div>
            <div className="paper-category-tabs" aria-label="纸张分类">
              {(['regular', 'special'] as PaperCategory[]).map((category) => (
                <button
                  key={category}
                  type="button"
                  className={paperCategory === category ? 'active' : ''}
                  onClick={() => setPaperCategory(category)}
                  disabled={isReplaying}
                >
                  {paperCategoryLabels[category]}
                </button>
              ))}
            </div>
          </div>
          <div className="paper-grid">
            {visiblePaperPresets.map((paper) => (
              <button
                key={paper.id}
                className={`paper-swatch ${paper.id === paperId ? 'selected' : ''}`}
                type="button"
                onClick={() => handlePaperChange(paper.id)}
                disabled={isReplaying}
                title={paper.name}
                aria-label={`选择${paper.name}`}
              >
                <span
                  className={`swatch-preview pattern-${paper.pattern} finish-${paper.finish ?? 'matte'}`}
                  style={{
                    '--paper-front': paper.front,
                    '--paper-back': paper.back,
                    '--paper-accent': paper.accent,
                  } as CSSProperties}
                />
                <span>{paper.name}</span>
              </button>
            ))}
          </div>
        </aside>

        <section
          className={`canvas-stage ${draftFold || hingeAdjustmentDraft ? 'has-draft' : ''} ${
            isReplaying ? 'is-replaying' : ''
          }`}
          aria-label="3D 折纸画布"
        >
          <OrigamiCanvas
            paper={selectedPaper}
            paperState={displayedPaperState}
            draftFold={isReplaying ? null : draftFold}
            hingeAdjustmentDraft={isReplaying ? null : hingeAdjustmentDraft}
            tutorialTarget={isReplaying ? null : currentStep}
            activeTool={isReplaying ? 'view' : activeTool}
            creaseMode={creaseMode}
            moveMode={moveMode}
            selectedTarget={isReplaying ? null : selectedTarget}
            selectedHingeId={isReplaying ? null : selectedHingeId}
            hingeAdjustmentMovingFaceIds={isReplaying ? [] : hingeAdjustmentDraft?.movingFaceIds ?? []}
            foldTargetMode={foldTargetMode}
            viewResetKey={viewResetKey}
            onDraftFold={isReplaying ? () => undefined : handleDraftChange}
            onMovePaper={isReplaying ? () => undefined : handleMovePaper}
            onSelectTarget={isReplaying ? () => undefined : handleSelectTarget}
            onSelectHinge={isReplaying ? () => undefined : handleSelectHinge}
            onStatus={isReplaying ? () => undefined : setStatus}
            onToolChange={isReplaying ? () => undefined : selectTool}
          />

          <div className="tool-palette" aria-label="折纸工具">
            <button
              type="button"
              className={activeTool === 'crease' ? 'active' : ''}
              onClick={() => selectTool('crease')}
              disabled={isReplaying}
              title="折痕工具 C"
            >
              <PenLine size={16} />
              <span>折痕</span>
              <kbd>C</kbd>
            </button>
            <button
              type="button"
              className={activeTool === 'fold' ? 'active' : ''}
              onClick={() => selectTool('fold')}
              disabled={isReplaying}
              title="折叠工具 F"
            >
              <FoldHorizontal size={16} />
              <span>折叠</span>
              <kbd>F</kbd>
            </button>
            <button
              type="button"
              className={activeTool === 'view' ? 'active' : ''}
              onClick={() => selectTool('view')}
              disabled={isReplaying}
              title="视角工具 V"
            >
              <Hand size={16} />
              <span>视角</span>
              <kbd>V</kbd>
            </button>
            <button
              type="button"
              className={activeTool === 'move' ? 'active' : ''}
              onClick={() => selectTool('move')}
              disabled={isReplaying}
              title="拖动工具 M"
            >
              <Move size={16} />
              <span>拖动</span>
              <kbd>M</kbd>
            </button>
            <button
              type="button"
              className={activeTool === 'select' ? 'active' : ''}
              onClick={() => selectTool('select')}
              disabled={isReplaying}
              title="选择工具 S"
            >
              <SearchCheck size={16} />
              <span>选择</span>
              <kbd>S</kbd>
            </button>
          </div>

          {activeTool === 'move' && !isReplaying ? (
            <div className="move-mode-switch" aria-label="拖动模式">
              <button
                type="button"
                className={moveMode === 'plane' ? 'active' : ''}
                onClick={() => handleMoveModeChange('plane')}
              >
                平面
              </button>
              <button
                type="button"
                className={moveMode === 'vertical' ? 'active' : ''}
                onClick={() => handleMoveModeChange('vertical')}
              >
                垂直
              </button>
              <span>Shift 临时垂直</span>
            </div>
          ) : hingeAdjustmentDraft ? (
            <div className="fold-control hinge-adjust-control" aria-label="折痕铰链调整">
              <div className="fold-control-top">
                <div className="fold-control-header">
                  <FoldHorizontal size={17} />
                  <span>折痕调整</span>
                  <strong>{formatAngle(hingeAdjustmentDraft.toAngle)}</strong>
                </div>
                <div className="layer-mode-note">
                  {adjustedFoldAngles.has(hingeAdjustmentDraft.ownerFoldId)
                    ? '已合并到原折痕'
                    : '将合并到原折痕'}
                </div>
              </div>
              <div className="fold-slider-row">
                <div className="fold-slider-field">
                  <div className="angle-ticks" aria-hidden="true">
                    {ANGLE_TICKS.map((angle) => (
                      <span key={angle}>{angle % 90 === 0 ? formatAngle(angle) : ''}</span>
                    ))}
                  </div>
                  <input
                    aria-label="调整折痕角度"
                    type="range"
                    min={ANGLE_MIN}
                    max={ANGLE_MAX}
                    step={ANGLE_SNAP_STEP}
                    list="hinge-angle-ticks"
                    value={snapAngle(hingeAdjustmentDraft.requestedAngle ?? hingeAdjustmentDraft.toAngle)}
                    onChange={(event) => updateHingeAdjustmentAngleFromSlider(Number(event.target.value))}
                  />
                  <datalist id="hinge-angle-ticks">
                    {ANGLE_TICKS.map((angle) => (
                      <option key={angle} value={angle} label={formatAngle(angle)} />
                    ))}
                  </datalist>
                </div>
                <label className="angle-input-field">
                  <span>角度</span>
                  <input
                    aria-label="输入折痕调整角度"
                    type="number"
                    min={ANGLE_MIN}
                    max={ANGLE_MAX}
                    step="1"
                    value={Math.round(hingeAdjustmentDraft.requestedAngle ?? hingeAdjustmentDraft.toAngle)}
                    onChange={(event) => updateHingeAdjustmentAngleFromInput(event.target.value)}
                  />
                </label>
                <div className="fold-actions">
                  <button type="button" onClick={flipHingeAdjustmentSide}>
                    切换侧
                  </button>
                  <button type="button" className="ghost-action" onClick={cancelHingeAdjustment}>
                    <X size={15} />
                    取消
                  </button>
                  <button
                    type="button"
                    className="primary-action"
                    onClick={applyHingeAdjustment}
                    disabled={hingeAdjustmentDraft.blocked}
                  >
                    <Check size={15} />
                    应用
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {activeTool === 'crease' && !isReplaying ? (
            <div className="crease-mode-switch" aria-label="折痕输入模式">
              <button
                type="button"
                className={creaseMode === 'node' ? 'active' : ''}
                onClick={() => handleCreaseModeChange('node')}
              >
                节点
              </button>
              <button
                type="button"
                className={creaseMode === 'free' ? 'active' : ''}
                onClick={() => handleCreaseModeChange('free')}
              >
                自由
              </button>
              <span>N 切换吸附</span>
            </div>
          ) : null}

          <div className={`risk-badge risk-${foldStatus.level}`} aria-label="折叠状态">
            <TriangleAlert size={15} />
            <strong>{foldStatus.label}</strong>
            <span>{foldStatus.message}</span>
          </div>

          <div className="canvas-hint">
            <CircleHelp size={15} />
            <span>{status}</span>
          </div>

          {replayPlayback ? (
            <div className="replay-bar" aria-label="动作重演">
              <div className="replay-copy">
                <Film size={16} />
                <strong>动作重演</strong>
                <span>{replayPlayback.label}</span>
              </div>
              <div className="replay-progress" aria-hidden="true">
                <i style={{ width: `${Math.round(replayOverallProgress * 100)}%` }} />
              </div>
              <span className="replay-count">{`${Math.min(replayPlayback.entryIndex + 1, replayPlayback.total)}/${replayPlayback.total}`}</span>
              <button type="button" onClick={() => stopReplay()}>
                <Square size={13} />
                停止
              </button>
            </div>
          ) : null}

          {draftFold && !isReplaying ? (
            <div className="fold-control" aria-label="折叠角度">
              <div className="fold-control-top">
                <div className="fold-control-header">
                  <FoldHorizontal size={17} />
                  <span>{editingHistoryIndex !== null ? `调整第 ${editingHistoryIndex + 1} 步` : draftLabel(draftFold)}</span>
                  <strong>{formatAngle(draftFold.angle)}</strong>
                </div>
                {draftFold.canUseStack ? (
                  <div className="layer-mode-switch" aria-label="折叠层数">
                    <button
                      type="button"
                      className={foldTargetMode === 'single' ? 'active' : ''}
                      onClick={() => handleFoldTargetModeChange('single')}
                    >
                      单层
                    </button>
                    <button
                      type="button"
                      className={foldTargetMode === 'stack' ? 'active' : ''}
                      onClick={() => handleFoldTargetModeChange('stack')}
                    >
                      整叠
                    </button>
                    <span>{`将折叠 ${draftFold.layerCount ?? 1} 层`}</span>
                  </div>
                ) : (
                  <div className="layer-mode-note">{`将折叠 ${draftFold.layerCount ?? 1} 层`}</div>
                )}
              </div>
              <div className="fold-slider-row">
                <div className="fold-slider-field">
                  <div className="angle-ticks" aria-hidden="true">
                    {ANGLE_TICKS.map((angle) => (
                      <span key={angle}>{angle % 90 === 0 ? formatAngle(angle) : ''}</span>
                    ))}
                  </div>
                  <input
                    aria-label="折叠角度"
                    type="range"
                    min={ANGLE_MIN}
                    max={ANGLE_MAX}
                    step={ANGLE_SNAP_STEP}
                    list="fold-angle-ticks"
                    value={snapAngle(draftFold.requestedAngle ?? draftFold.angle)}
                    onChange={(event) => updateDraftAngleFromSlider(Number(event.target.value))}
                  />
                  <datalist id="fold-angle-ticks">
                    {ANGLE_TICKS.map((angle) => (
                      <option key={angle} value={angle} label={formatAngle(angle)} />
                    ))}
                  </datalist>
                </div>
                <label className="angle-input-field">
                  <span>角度</span>
                  <input
                    aria-label="输入折叠角度"
                    type="number"
                    min={ANGLE_MIN}
                    max={ANGLE_MAX}
                    step="1"
                    value={Math.round(draftFold.requestedAngle ?? draftFold.angle)}
                    onChange={(event) => updateDraftAngleFromInput(event.target.value)}
                  />
                </label>
                <div className="fold-actions">
                  <button type="button" onClick={flipDraftSide}>
                    反向
                  </button>
                  <button type="button" className="ghost-action" onClick={cancelDraft}>
                    <X size={15} />
                    取消
                  </button>
                  <button
                    type="button"
                    className="primary-action"
                    onClick={editingHistoryIndex !== null ? replaceHistoryFold : handleApplyDraft}
                    disabled={draftFold.blocked}
                  >
                    <Check size={15} />
                    确认
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        <aside className={`tutorial-panel ${tutorialCollapsed ? 'collapsed' : ''}`} aria-label="教程步骤">
          {tutorialCollapsed ? (
            <button
              type="button"
              className="tutorial-collapsed-tab"
              onClick={() => setTutorialCollapsed(false)}
              title="展开教程"
              aria-label="展开教程栏"
            >
              <BookOpen size={17} />
              <span>教程</span>
              <small>{`${stepIndex + 1}/${selectedTutorial.steps.length}`}</small>
            </button>
          ) : (
            <>
              <div className="panel-topline">
                <span className="panel-title">
                  <BookOpen size={17} />
                  <span>教程</span>
                </span>
                <button
                  type="button"
                  className="tutorial-collapse-button"
                  onClick={() => setTutorialCollapsed(true)}
                  title="收起教程"
                  aria-label="收起教程栏"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="tutorial-picker" role="list" aria-label="教程列表">
                {tutorials.map((tutorial) => (
                  <button
                    key={tutorial.id}
                    type="button"
                    className={tutorial.id === tutorialId ? 'selected' : ''}
                    onClick={() => handleTutorialChange(tutorial.id)}
                  >
                    {tutorial.name}
                  </button>
                ))}
              </div>

              <div className="tutorial-summary">
                <strong>{selectedTutorial.name}</strong>
                <span>{selectedTutorial.description}</span>
              </div>

              <div className="step-list">
                {selectedTutorial.steps.map((step, index) => (
                  <button
                    key={step.id}
                    type="button"
                    className={`step-card ${index === stepIndex ? 'current' : ''} ${
                      index < stepIndex ? 'done' : ''
                    }`}
                    onClick={() => {
                      setMode('tutorial')
                      setStepIndex(index)
                      setDraftFold(null)
                      setStatus(`当前步骤：${step.title}`)
                    }}
                  >
                    <span className="step-thumb" aria-hidden="true">
                      <span className={step.kind === 'mountain' ? 'crease mountain' : 'crease valley'} />
                    </span>
                    <span className="step-copy">
                      <strong>{step.title}</strong>
                      <small>
                        {step.kind === 'mountain' ? '山折' : '谷折'} {formatAngle(step.angle)}
                        {step.target === 'visibleStack' ? ' · 整叠' : ''}
                      </small>
                    </span>
                  </button>
                ))}
              </div>

              <div className="tutorial-actions">
                <button
                  type="button"
                  onClick={() => setStepIndex((index) => Math.max(index - 1, 0))}
                  disabled={stepIndex === 0}
                  title="上一步"
                >
                  <ChevronLeft size={16} />
                </button>
                <button type="button" className="play-step" onClick={handlePlayStep}>
                  <Play size={15} />
                  演示
                </button>
                <button
                  type="button"
                  onClick={() => setStepIndex((index) => Math.min(index + 1, selectedTutorial.steps.length - 1))}
                  disabled={stepIndex === selectedTutorial.steps.length - 1}
                  title="下一步"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className={`completion-note ${tutorialComplete ? 'show' : ''}`}>
                <Check size={16} />
                <span>{tutorialComplete ? `接近完成：${selectedTutorial.completeName}` : '照着蓝色虚线拖动即可吸附'}</span>
              </div>
            </>
          )}
        </aside>
      </section>

      <footer className="history-strip" aria-label="折叠历史">
        <span className="history-label">历史</span>
        <div className="history-track">
          {visibleHistory.length === 0 ? (
            <span className="empty-history">还没有折痕</span>
          ) : (
            folds.map((fold, index) => (
              <button
                key={fold.id}
                type="button"
                className={`${fold.source === 'tutorial' ? 'tutorial-dot' : ''} ${
                  editingHistoryIndex === visibleHistory[index]?.historyIndex ? 'editing-dot' : ''
                } ${adjustedFoldAngles.has(fold.id) ? 'adjusted-dot' : ''}`}
                onClick={() => handleHistoryJump(visibleHistory[index]?.historyIndex ?? index)}
                title={`调整 ${fold.label}：${describeFold(fold)}`}
              >
                <span>{index + 1}</span>
                {adjustedFoldAngles.has(fold.id) ? <i aria-hidden="true" /> : null}
              </button>
            ))
          )}
        </div>
      </footer>
    </main>
  )
}

export default App
