export type ZoneId = 'kantin' | 'taman' | 'kelas';

export type TimeOfDay = 'morning' | 'noon' | 'afternoon' | 'golden';

export type ChapterId = 'prologue' | 'chapter1' | 'chapter2' | 'chapter3' | 'epilogue';

export type GamePhase =
  | 'title'
  | 'chapter_card'
  | 'story'
  | 'playing'
  | 'notebook_feedback'
  | 'title_reveal'
  | 'paused'
  | 'ended';

export type CharacterId =
  | 'raka'
  | 'raka_inner'
  | 'bima'
  | 'bu_tini'
  | 'nadia'
  | 'pak_darman'
  | 'oren'
  | 'mahasiswa_1'
  | 'mahasiswa_2'
  | 'narator';

export interface DialogueChoiceOption {
  id: 'A' | 'B' | 'C';
  text: string;
  quality: 'best' | 'middle' | 'bad' | 'worst';
  scoreDelta: number;
  cleanlinessPenalty?: number;
  worldEffect:
    | 'bima_helps_clean'
    | 'clean_quietly'
    | 'bima_leaves_dirty'
    | 'nadia_waits_happy'
    | 'only_own_trash'
    | 'abandon_taman'
    | 'throw_last_trash'
    | 'leave_last_trash'
    | 'move_trash_other_desk';
  followupLines: DialogueLine[];
  reflectionNote: string;
}

export interface DialogueLine {
  speaker: CharacterId;
  text: string;
  italic?: boolean;
  cameraPreset?:
    | 'sweep_campus'
    | 'kantin_table4'
    | 'kantin_rack'
    | 'taman_benches'
    | 'taman_darman'
    | 'kelas_desk'
    | 'kelas_door_oren'
    | 'epilogue_kantin'
    | 'epilogue_taman'
    | 'epilogue_kelas'
    | 'epilogue_gate_bima'
    | 'player';
  worldCue?:
    | 'oren_table4'
    | 'oren_bench'
    | 'oren_door'
    | 'oren_follow'
    | 'bima_throw_cup'
    | 'spawn_happy_kantin'
    | 'spawn_happy_taman'
    | 'spawn_next_class';
  choices?: DialogueChoiceOption[];
}

export interface StorySceneSpec {
  id: string;
  chapter: ChapterId;
  lines: DialogueLine[];
}

export interface ChapterCardSpec {
  id: ChapterId;
  chapterLabel: string;
  title: string;
  timeLabel: string;
  doodle: 'gate' | 'kantin' | 'taman' | 'kelas' | 'sunset';
  marginNote: string;
  timeOfDay: TimeOfDay;
}

export type TrashVisualKind =
  | 'food_box'
  | 'leaf_pile'
  | 'food_tissue'
  | 'plastic_cup'
  | 'plastic_bottle'
  | 'plastic_wrapper'
  | 'soda_can'
  | 'dirty_tissue'
  | 'cigarette_butt'
  | 'used_mask'
  | 'mixed_trash';

export interface SpotSpec {
  id: string;
  missionIndex: number;
  zone: ZoneId;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface TrashItemSpec {
  id: string;
  spotId: string;
  missionIndex: number; // 0 = Kantin, 1 = Taman, 2 = Kelas
  zone: ZoneId;
  kind: TrashVisualKind;
  name: string;
  x: number;
  y: number;
  z: number;
  isOthersTrash?: boolean;
}

export interface TrashItemState extends TrashItemSpec {
  status: 'world' | 'carried' | 'disposed';
}

export type WipeVisualKind = 'table_stain' | 'bench_dirt' | 'whiteboard_chalk';

export interface WipeTaskSpec {
  id: string;
  spotId: string;
  missionIndex: number;
  zone: ZoneId;
  kind: WipeVisualKind;
  name: string;
  checklistLabel: string;
  actionVerb: 'LAP' | 'HAPUS';
  x: number;
  y: number;
  z: number;
  interactX: number;
  interactZ: number;
  interactRadius: number;
}

export interface WipeTaskState extends WipeTaskSpec {
  done: boolean;
}

export type TidyVisualKind =
  | 'canteen_chair'
  | 'flower_pot'
  | 'garden_bench'
  | 'classroom_desk'
  | 'teacher_markers';

export interface TidyTaskSpec {
  id: string;
  spotId: string;
  missionIndex: number;
  zone: ZoneId;
  kind: TidyVisualKind;
  name: string;
  checklistGroup: string;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  messyRotY: number;
  tidyRotY: number;
  messyTiltZ?: number;
  deskId?: string;
  benchId?: string;
}

export interface TidyTaskState extends TidyTaskSpec {
  done: boolean;
}

export type ReturnVisualKind = 'tray' | 'tumbler' | 'book' | 'charger' | 'hat';

export interface ReturnItemSpec {
  id: string;
  spotId: string;
  missionIndex: number;
  zone: ZoneId;
  kind: ReturnVisualKind;
  name: string;
  checklistLabel: string;
  ownerLabel: string;
  isTray?: boolean;
  x: number;
  y: number;
  z: number;
  acceptedTargetIds: string[];
}

export interface ReturnItemState extends ReturnItemSpec {
  status: 'world' | 'carried' | 'returned';
}

export type DropTargetKind = 'tray_rack' | 'lost_found_box' | 'owner_npc';

export interface DropTargetSpec {
  id: string;
  missionIndex: number;
  zone: ZoneId;
  kind: DropTargetKind;
  name: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface GeneralBinSpec {
  id: string;
  zone: ZoneId;
  x: number;
  z: number;
  rotationY: number;
}

export interface SpotChecklistRow {
  key: string;
  label: string;
  doneCount: number;
  totalCount: number;
  completed: boolean;
}

export interface SpotProgressInfo {
  spotId: string;
  spotName: string;
  missionIndex: number;
  rows: SpotChecklistRow[];
  doneActions: number;
  totalActions: number;
  remainingActions: number;
  completed: boolean;
  earnedStreakBonus: boolean;
}

export interface CircleObstacle {
  id: string;
  x: number;
  z: number;
  r: number;
}

export interface BoxObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ChapterChoiceRecord {
  chapterIndex: number; // 0 = Bab 1, 1 = Bab 2, 2 = Bab 3
  chapterTitle: string;
  zoneLabel: string;
  choiceId: 'A' | 'B' | 'C';
  choiceText: string;
  quality: DialogueChoiceOption['quality'];
  scoreDelta: number;
  reflectionNote: string;
  ethicsNote: string;
}

export interface GradeInfo {
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  title: string;
  description: string;
}

export type PromptActionType =
  | 'trash'
  | 'bin'
  | 'wipe'
  | 'tidy'
  | 'return_pickup'
  | 'return_drop';

export interface NearbyPrompt {
  type: PromptActionType;
  id: string;
  label: string;
  sublabel: string;
  keyBadge: string;
  isHold?: boolean;
  isOthersTrash?: boolean;
  screenX: number;
  screenY: number;
  visible: boolean;
}

export interface ActiveHoldProgress {
  taskId: string;
  label: string;
  actionVerb: 'LAP' | 'HAPUS';
  progress: number; // 0..1
  screenX: number;
  screenY: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'warning' | 'info';
}

export interface MinimapEntity {
  id: string;
  x: number;
  z: number;
  kind: 'trash' | 'wipe' | 'tidy' | 'return' | 'dropoff';
  isOthersTrash?: boolean;
}

export type InteractVerb =
  | 'AMBIL'
  | 'BUANG'
  | 'LAP'
  | 'HAPUS'
  | 'RAPIKAN'
  | 'ANTAR'
  | 'PENUH';

export interface HudSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  nearbyPrompt: NearbyPrompt | null;
  nearGeneralBin: boolean;
  nearestSpotId: string | null;
  holdProgress: ActiveHoldProgress | null;
  canInteract: boolean;
  interactVerb: InteractVerb;
  interactIsHold: boolean;
  activeDots: MinimapEntity[];
  currentZoneLabel: string;
  reachedPrologueGoal: boolean;
  reachedTransitGoal: boolean;
  activeWaypoint?: { x: number; z: number; label: string } | null;
  activeGoal?: { x: number; z: number; label: string } | null;
}

export type SurveyAnswer = 'ya_selalu' | 'kadang' | 'belum' | null;

export interface ReflectionAnswers {
  feelingOthersTrash: string;
  habitToChange: string;
  whyUserResponsibility: string;
}
