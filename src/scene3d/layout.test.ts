import { describe, expect, it } from 'vitest';
import { buildSeatLayout, seatPosition, seatYawRad } from './layout';
import { SEATS } from './sceneConfig';

const R = SEATS.ringRadius;
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe('layout 六边形座位几何', () => {
  it('生成 6 个互不重叠的座位', () => {
    const layout = buildSeatLayout();
    expect(layout).toHaveLength(6);
    const keys = new Set(layout.map((s) => s.position.map((n) => n.toFixed(3)).join(',')));
    expect(keys.size).toBe(6);
  });

  it('所有座位都在座位环半径上', () => {
    for (let i = 0; i < 6; i += 1) {
      const [x, y, z] = seatPosition(i);
      expect(Math.hypot(x, z)).toBeCloseTo(R, 5);
      expect(y).toBe(0);
    }
  });

  it('席 0 位于 +Z（近镜头侧）', () => {
    const [x, , z] = seatPosition(0);
    expect(x).toBeCloseTo(0, 5);
    expect(z).toBeCloseTo(R, 5);
  });

  it('席 3 与席 0 正对（对座 2R）', () => {
    expect(dist(seatPosition(0), seatPosition(3))).toBeCloseTo(2 * R, 5);
  });

  it('相邻座位距离等于环半径（等边）', () => {
    expect(dist(seatPosition(0), seatPosition(1))).toBeCloseTo(R, 5);
  });

  it('每个座位朝向桌心', () => {
    for (let i = 0; i < 6; i += 1) {
      const yaw = seatYawRad(i);
      const [x, , z] = seatPosition(i);
      // 角色前向 = (sin yaw, 0, cos yaw)，应指向桌心方向 (-x, 0, -z) 的单位向量
      const len = Math.hypot(x, z);
      const dirToCenter = [-x / len, -z / len];
      expect(Math.sin(yaw)).toBeCloseTo(dirToCenter[0], 5);
      expect(Math.cos(yaw)).toBeCloseTo(dirToCenter[1], 5);
    }
  });
});
