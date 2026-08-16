import { Canvas } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { CAMERA, PALETTE } from './sceneConfig';
import { CameraRig, cameraPositionFromSpherical } from './CameraRig';
import { TavernEnvironment } from './TavernEnvironment';
import { TavernTable } from './TavernTable';
import { CharacterModel } from './CharacterModel';
import { buildSeatLayout } from './layout';
import type { SeatAnim } from './animState';

/** 渲染某一席所需的全部信息。 */
export interface SceneSeat {
  id: string;
  name: string;
  isHuman: boolean;
  accent: string;
  anim: SeatAnim;
}

export interface TavernSceneProps {
  seats: SceneSeat[];
  /** 是否强制显示全部名牌（否则仅发言/反应时浮现） */
  showLabels: boolean;
}

function statusOf(seat: SceneSeat): { text: string; color: string } | null {
  if (seat.anim.state === 'talking') return { text: '发言中', color: PALETTE.neonCyan };
  if (seat.anim.state === 'react') return { text: '反应', color: PALETTE.magenta };
  if (seat.isHuman) return { text: '真人', color: PALETTE.gold };
  return null;
}

/** 席位全息名牌：默认隐藏，发言/反应/开启全显时浮现。 */
function SeatLabel({ seat, visible }: { seat: SceneSeat; visible: boolean }) {
  const status = statusOf(seat);
  if (!visible) return null;
  return (
    <Html center distanceFactor={9} position={[0, 1.7, 0]} occlude={false} zIndexRange={[10, 0]}>
      <div className="seat-label" style={{ borderColor: status?.color ?? PALETTE.dimText }}>
        <span className="seat-label__name">{seat.name}</span>
        {status ? (
          <span className="seat-label__status" style={{ color: status.color }}>
            {status.text}
          </span>
        ) : null}
      </div>
    </Html>
  );
}

/** 3D 酒馆场景根组件。 */
export function TavernScene({ seats, showLabels }: TavernSceneProps) {
  const layout = buildSeatLayout();
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{
        position: cameraPositionFromSpherical(),
        fov: CAMERA.fov,
        near: CAMERA.near,
        far: CAMERA.far,
      }}
    >
      <CameraRig />
      <TavernEnvironment />
      <TavernTable />
      {seats.map((seat, index) => {
        const slot = layout[index];
        if (!slot) return null;
        const active = seat.anim.state !== 'idle';
        return (
          <group key={seat.id} position={slot.position}>
            <CharacterModel
              name={seat.name}
              accent={seat.accent}
              isHuman={seat.isHuman}
              anim={seat.anim}
              position={[0, 0, 0]}
              yawRad={slot.yawRad}
            />
            <SeatLabel seat={seat} visible={showLabels || active} />
          </group>
        );
      })}
    </Canvas>
  );
}
