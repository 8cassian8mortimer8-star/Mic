import { SEATS, degToRad } from './sceneConfig';

/** 三维坐标元组（米）。 */
export type Vec3 = readonly [number, number, number];

/** 座位 i 相对 +Z 轴的方位角（弧度）。席 0 在 +Z（近镜头侧），逆时针递增。 */
export function seatAngleRad(index: number, count: number = SEATS.count, offsetDeg: number = SEATS.angleOffsetDeg): number {
  return degToRad(offsetDeg) + (index * 2 * Math.PI) / count;
}

/** 座位 i 的世界坐标（角色锚点，位于座位环上，y=0）。 */
export function seatPosition(index: number, ringRadius: number = SEATS.ringRadius, count: number = SEATS.count): Vec3 {
  const theta = seatAngleRad(index, count);
  return [ringRadius * Math.sin(theta), 0, ringRadius * Math.cos(theta)];
}

/**
 * 座位 i 的角色朝向（绕 Y 轴弧度），使角色面朝桌心 (0,0,0)。
 * three.js 中物体默认朝 +Z；朝桌心即朝向「−自身方位」方向。
 */
export function seatYawRad(index: number, ringRadius: number = SEATS.ringRadius, count: number = SEATS.count): number {
  const [x, , z] = seatPosition(index, ringRadius, count);
  // 朝向向量 = (0,0,0) - (x,0,z) = (-x, 0, -z)；yaw = atan2(dirX, dirZ)
  return Math.atan2(-x, -z);
}

/** 六个座位的完整布局表。 */
export interface SeatLayout {
  index: number;
  position: Vec3;
  yawRad: number;
}

export function buildSeatLayout(count: number = SEATS.count, ringRadius: number = SEATS.ringRadius): SeatLayout[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    position: seatPosition(index, ringRadius, count),
    yawRad: seatYawRad(index, ringRadius, count),
  }));
}
