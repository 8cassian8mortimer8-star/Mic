/** 角色/镜头骨骼动画的纯数学工具（可测试）。 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 把角度规范到 (-PI, PI]。 */
export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** 指数阻尼（帧率无关）。lambda 越大收敛越快。 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** 角度版指数阻尼，处理 ±PI 环绕。 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const delta = normalizeAngle(target - current);
  return current + delta * (1 - Math.exp(-lambda * dt));
}

/**
 * 依据角速度上限（slew，弧度/秒）把 current 朝 target 逼近，制造「重量感」。
 * 与 dampAngle 不同：这是硬限速，视线移动不会瞬移。
 */
export function slewAngle(current: number, target: number, maxRateRadPerSec: number, dt: number): number {
  const delta = normalizeAngle(target - current);
  const maxStep = maxRateRadPerSec * dt;
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}
