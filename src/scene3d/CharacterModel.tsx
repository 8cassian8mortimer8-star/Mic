import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Group } from 'three';
import { Vector3 } from 'three';
import { ANIM, CHARACTER, PALETTE, degToRad } from './sceneConfig';
import { clamp, dampAngle, slewAngle } from './rigMath';
import type { SeatAnim } from './animState';
import type { Vec3 } from './layout';

export interface CharacterModelProps {
  name: string;
  accent: string;
  isHuman: boolean;
  anim: SeatAnim;
  position: Vec3;
  yawRad: number;
}

const _target = new Vector3();
const _headWorld = new Vector3();

/**
 * 程序化低多边形角色：固定入座，支持 idle / talking / react 三态 + 头部注视跟随。
 * 不依赖外部骨骼资源（离线保证），动画直接对关节组做旋转插值。
 */
export function CharacterModel({ name, accent, isHuman, anim, position, yawRad }: CharacterModelProps) {
  const root = useRef<Group>(null);
  const torso = useRef<Group>(null);
  const neck = useRef<Group>(null);
  const head = useRef<Group>(null);
  const jaw = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const reactT = useRef(0);
  const lastReactKind = useRef(anim.reactKind);
  const { camera } = useThree();

  // react 种类变化时重置一次性动作计时
  if (anim.reactKind !== lastReactKind.current) {
    lastReactKind.current = anim.reactKind;
    reactT.current = 0;
  }

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const headYawMax = degToRad(ANIM.headYawMaxDeg);
    const headPitchMax = degToRad(ANIM.headPitchMaxDeg);
    const slew = degToRad(ANIM.slewDegPerSec);

    // ---- 三态姿态 ----
    if (torso.current) {
      // 待机呼吸：胸廓微起伏
      const breathe = Math.sin(t * ANIM.breatheHz * Math.PI * 2) * ANIM.breatheAmp;
      torso.current.scale.y = 1 + breathe;
      torso.current.position.y = breathe * 0.5;
      torso.current.rotation.x = 0;
      torso.current.rotation.z = 0;
    }
    if (armL.current) armL.current.rotation.x = 0;
    if (armR.current) armR.current.rotation.x = 0;
    if (jaw.current) jaw.current.rotation.x = 0;

    if (anim.state === 'talking') {
      // 下颌开合 + 身体微前倾 + 单手手势
      if (jaw.current) jaw.current.rotation.x = Math.abs(Math.sin(t * ANIM.jawHz)) * ANIM.jawAmp;
      if (torso.current) torso.current.rotation.x = 0.12;
      if (armR.current) armR.current.rotation.x = -0.9 + Math.sin(t * ANIM.jawHz * 0.5) * 0.15;
    } else if (anim.state === 'react') {
      reactT.current += delta * 1000;
      const k = clamp(reactT.current / ANIM.reactDurationMs, 0, 1);
      const env = Math.sin(k * Math.PI); // 0→1→0 包络
      if (anim.reactKind === 'startle') {
        if (torso.current) torso.current.rotation.x = -0.35 * env; // 后仰吃惊
        if (armL.current) armL.current.rotation.x = -0.8 * env;
        if (armR.current) armR.current.rotation.x = -0.8 * env;
      } else if (anim.reactKind === 'shake') {
        if (torso.current) torso.current.rotation.z = Math.sin(k * Math.PI * 4) * 0.12 * (1 - k); // 摇头
      } else {
        if (torso.current) torso.current.rotation.x = 0.3 * env; // 点头
      }
    }

    // ---- 头部注视跟随（IK 式，正交叠加）----
    if (neck.current && head.current) {
      head.current.getWorldPosition(_headWorld);
      _target.copy(camera.position).sub(_headWorld);
      // 期望的世界偏航/俯仰
      const desiredYawWorld = Math.atan2(_target.x, _target.z);
      const distXZ = Math.hypot(_target.x, _target.z);
      const desiredPitch = clamp(Math.atan2(_target.y, distXZ), -headPitchMax, headPitchMax);
      // 转为相对角色朝向的局部偏航
      const localYaw = clamp(desiredYawWorld - yawRad, -headYawMax, headYawMax);
      // 颈/头分担
      neck.current.rotation.y = slewAngle(neck.current.rotation.y, localYaw * ANIM.neckShare, slew, delta);
      head.current.rotation.y = dampAngle(head.current.rotation.y, localYaw * ANIM.headShare, 10, delta);
      head.current.rotation.x = dampAngle(head.current.rotation.x, -desiredPitch, 10, delta);
    }
  });

  const c = CHARACTER;
  const bodyColor = isHuman ? PALETTE.gold : accent;
  return (
    <group ref={root} position={position} rotation={[0, yawRad, 0]} name={`seat-${name}`}>
      {/* 骨盆/底座（座位高度） */}
      <group position={[0, c.seatHeight, 0]}>
        {/* 胸廓 */}
        <group ref={torso} position={[0, c.torsoHeight / 2, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[c.torsoRadius, c.torsoRadius * 1.15, c.torsoHeight, 12]} />
            <meshStandardMaterial color={bodyColor} roughness={0.6} metalness={0.2} />
          </mesh>
          {/* 左臂 */}
          <group ref={armL} position={[-c.shoulderWidth / 2, c.torsoHeight / 2 - 0.05, 0]}>
            <mesh castShadow position={[0, -0.2, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
              <meshStandardMaterial color={bodyColor} roughness={0.7} />
            </mesh>
          </group>
          {/* 右臂 */}
          <group ref={armR} position={[c.shoulderWidth / 2, c.torsoHeight / 2 - 0.05, 0]}>
            <mesh castShadow position={[0, -0.2, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
              <meshStandardMaterial color={bodyColor} roughness={0.7} />
            </mesh>
          </group>
          {/* 颈 + 头 */}
          <group ref={neck} position={[0, c.torsoHeight / 2 + c.neckHeight, 0]}>
            <group ref={head} position={[0, c.headRadius, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[c.headRadius, 20, 16]} />
                <meshStandardMaterial color={PALETTE.paper} roughness={0.5} />
              </mesh>
              {/* 下颌（说话时开合） */}
              <group ref={jaw} position={[0, -c.headRadius * 0.3, c.headRadius * 0.55]}>
                <mesh>
                  <boxGeometry args={[c.headRadius * 0.9, c.headRadius * 0.4, c.headRadius * 0.6]} />
                  <meshStandardMaterial color={PALETTE.paper} roughness={0.5} />
                </mesh>
              </group>
              {/* 全息发髻/标识（AI 青色，真人金色） */}
              <mesh position={[0, c.headRadius * 1.1, 0]}>
                <torusGeometry args={[c.headRadius * 0.5, 0.015, 8, 24]} />
                <meshStandardMaterial color={isHuman ? PALETTE.gold : PALETTE.neonCyan} emissive={isHuman ? PALETTE.gold : PALETTE.neonCyan} emissiveIntensity={1.2} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
