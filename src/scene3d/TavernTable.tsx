import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { PALETTE, TABLE } from './sceneConfig';

/** 霓虹八卦圆桌：桌面 + 底座 + 中央缓转的全息八卦环。 */
export function TavernTable() {
  const bagua = useRef<Group>(null);
  useFrame((state, delta) => {
    if (bagua.current) bagua.current.rotation.y += delta * 0.4; // 全息缓转
    void state;
  });

  return (
    <group>
      {/* 桌面 */}
      <mesh position={[0, TABLE.topHeight, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[TABLE.radius, TABLE.radius, TABLE.topThickness, 48]} />
        <meshStandardMaterial color={PALETTE.tableTop} roughness={0.35} metalness={0.5} />
      </mesh>
      {/* 桌面青铜描边 */}
      <mesh position={[0, TABLE.topHeight, 0]}>
        <torusGeometry args={[TABLE.radius, 0.03, 12, 64]} />
        <meshStandardMaterial color={PALETTE.gold} emissive={PALETTE.gold} emissiveIntensity={0.4} roughness={0.4} metalness={0.8} />
      </mesh>
      {/* 底座 */}
      <mesh position={[0, TABLE.baseHeight / 2, 0]} castShadow>
        <cylinderGeometry args={[TABLE.baseRadius, TABLE.baseRadius * 1.3, TABLE.baseHeight, 24]} />
        <meshStandardMaterial color={PALETTE.panel} roughness={0.6} metalness={0.4} />
      </mesh>
      {/* 全息八卦环（中央缓转） */}
      <group ref={bagua} position={[0, TABLE.topHeight + 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh>
          <torusGeometry args={[TABLE.baguaRadius, 0.02, 10, 48]} />
          <meshStandardMaterial color={PALETTE.neonCyan} emissive={PALETTE.neonCyan} emissiveIntensity={1.6} transparent opacity={0.9} />
        </mesh>
        <mesh>
          <torusGeometry args={[TABLE.baguaRadius * 0.6, 0.015, 10, 40]} />
          <meshStandardMaterial color={PALETTE.magenta} emissive={PALETTE.magenta} emissiveIntensity={1.2} transparent opacity={0.8} />
        </mesh>
      </group>
      {/* 桌面全息投影微光 */}
      <pointLight position={[0, TABLE.topHeight + 0.4, 0]} color={PALETTE.neonCyan} intensity={6} distance={4} />
    </group>
  );
}
