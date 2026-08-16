import { OrbitControls } from '@react-three/drei';
import { CAMERA, degToRad } from './sceneConfig';
import type { Vec3 } from './layout';

/** 由球面角计算相机初始位置（注视点为 (0, targetHeight, 0)）。 */
export function cameraPositionFromSpherical(
  azimuthDeg: number = CAMERA.defaultAzimuthDeg,
  polarDeg: number = CAMERA.defaultPolarDeg,
  distance: number = CAMERA.distance,
  targetHeight: number = CAMERA.targetHeight,
): Vec3 {
  const polar = degToRad(polarDeg);
  const azimuth = degToRad(azimuthDeg);
  const x = distance * Math.sin(polar) * Math.sin(azimuth);
  const y = distance * Math.cos(polar);
  const z = distance * Math.sin(polar) * Math.cos(azimuth);
  return [x, targetHeight + y, z];
}

/**
 * 第三人称可移动镜头：围绕桌心轨道运动，带阻尼与角度/距离钳制。
 * 参数见 docs/3d-redesign/03-camera-config.md。
 */
export function CameraRig() {
  return (
    <OrbitControls
      makeDefault
      target={[0, CAMERA.targetHeight, 0]}
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minDistance={CAMERA.minDistance}
      maxDistance={CAMERA.maxDistance}
      minPolarAngle={degToRad(CAMERA.polarMinDeg)}
      maxPolarAngle={degToRad(CAMERA.polarMaxDeg)}
      rotateSpeed={0.6}
      zoomSpeed={0.7}
    />
  );
}
