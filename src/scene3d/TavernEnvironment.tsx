import { PALETTE } from './sceneConfig';

/** 赛博灯笼：纸灯外壳 + 内部霓虹灯丝。 */
function Lantern({ position, color }: { position: [number, number, number]; color: string }) {
  return (
    <group position={position}>
      {/* 吊线 */}
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.005, 0.005, 1.2, 6]} />
        <meshStandardMaterial color={PALETTE.dimText} />
      </mesh>
      {/* 灯笼外壳（椭球） */}
      <mesh castShadow>
        <sphereGeometry args={[0.28, 16, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} transparent opacity={0.95} />
      </mesh>
      <pointLight color={color} intensity={5} distance={6} />
    </group>
  );
}

/** 酒馆环境：地面、薄雾、灯笼阵列、灯光与远景渐隐。 */
export function TavernEnvironment() {
  return (
    <group>
      {/* 雾化远景（深靛渐隐，聚焦桌面） */}
      <fog attach="fog" args={[PALETTE.bg, 9, 26]} />
      <color attach="background" args={[PALETTE.bg]} />

      {/* 灯光 */}
      <ambientLight color={PALETTE.dimText} intensity={0.35} />
      {/* 桌面主光（暖金方向光，投阴影；比点光阴影更省） */}
      <directionalLight position={[0, 6, 2]} color={PALETTE.gold} intensity={1.6} castShadow />
      {/* 桌面暖光氛围填充 */}
      <pointLight position={[0, 3, 0]} color={PALETTE.gold} intensity={10} distance={12} />
      {/* 青色轮廓补光 */}
      <directionalLight position={[-6, 4, -4]} color={PALETTE.neonCyan} intensity={0.6} />
      <directionalLight position={[6, 3, 4]} color={PALETTE.magenta} intensity={0.35} />

      {/* 地面 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[14, 48]} />
        <meshStandardMaterial color={PALETTE.panel} roughness={0.9} metalness={0.1} />
      </mesh>
      {/* 地面霓虹回纹（六边形外圈暗示） */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[3.0, 3.06, 6]} />
        <meshStandardMaterial color={PALETTE.neonCyan} emissive={PALETTE.neonCyan} emissiveIntensity={0.8} transparent opacity={0.5} />
      </mesh>

      {/* 赛博灯笼阵列（错落悬挂） */}
      <Lantern position={[2.2, 3.4, 2.2]} color={PALETTE.gold} />
      <Lantern position={[-2.4, 3.8, 2.0]} color={PALETTE.magenta} />
      <Lantern position={[2.4, 3.9, -2.2]} color={PALETTE.neonCyan} />
      <Lantern position={[-2.2, 3.5, -2.4]} color={PALETTE.gold} />
    </group>
  );
}
