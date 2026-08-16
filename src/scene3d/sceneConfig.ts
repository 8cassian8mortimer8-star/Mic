/**
 * 3D 酒馆场景的参数单一来源。
 * 文档 docs/3d-redesign/* 中的数值是本文件的说明性拷贝；改参数请改这里。
 * 所有距离单位为米，角度配置用「度」便于阅读，运行时转换为弧度。
 */

export const PALETTE = {
  bg: '#0b0f1a',
  panel: '#101728',
  tableTop: '#141d33',
  tableTrim: '#2a3b5c',
  neonCyan: '#36f5e4',
  magenta: '#ff3d81',
  gold: '#ffb454',
  paper: '#f4ead8',
  dimText: '#8aa3c8',
} as const;

export const TABLE = {
  radius: 1.6,
  topHeight: 0.95,
  topThickness: 0.08,
  baseRadius: 0.5,
  baseHeight: 0.9,
  /** 八卦全息环半径（桌面中央） */
  baguaRadius: 0.55,
} as const;

export const SEATS = {
  count: 6,
  /** 桌心到每席锚点的距离 */
  ringRadius: 2.6,
  /** 起始角偏移（度），席 0 位于 +Z（近镜头侧） */
  angleOffsetDeg: 0,
} as const;

export const CHARACTER = {
  /** 坐姿总高 */
  seatedHeight: 1.25,
  headRadius: 0.14,
  torsoHeight: 0.55,
  torsoRadius: 0.2,
  shoulderWidth: 0.42,
  neckHeight: 0.08,
  /** 座位面离地高度 */
  seatHeight: 0.55,
} as const;

export const CAMERA = {
  fov: 55,
  /** 窄屏（手机）FOV 微调 */
  fovNarrow: 62,
  near: 0.1,
  far: 120,
  distance: 6.8,
  minDistance: 4.2,
  maxDistance: 11.0,
  targetHeight: 1.0,
  defaultPolarDeg: 42,
  polarMinDeg: 22,
  polarMaxDeg: 68,
  defaultAzimuthDeg: 0,
  /** 窄屏距离微调 */
  distanceNarrow: 7.6,
  /** 指数阻尼系数（每秒） */
  damping: 8,
} as const;

export const ANIM = {
  /** 最近一条消息距今多少毫秒内视为「仍在说话」 */
  talkWindowMs: 3500,
  /** 头部跟随钳制 */
  headYawMaxDeg: 70,
  headPitchMaxDeg: 35,
  /** 颈/头偏航分担比例（合计 1） */
  neckShare: 0.4,
  headShare: 0.6,
  /** 视线角速度上限（度/秒），制造重量感 */
  slewDegPerSec: 240,
  /** react 一次性动作时长（毫秒） */
  reactDurationMs: 1000,
  /** 待机呼吸频率（Hz）与幅度 */
  breatheHz: 0.25,
  breatheAmp: 0.02,
  /** 说话时下颌开合频率（Hz）与幅度（弧度） */
  jawHz: 9,
  jawAmp: 0.28,
} as const;

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}
