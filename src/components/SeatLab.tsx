import type { Seat } from '../game/types';

const AI_AVATARS: Record<string, string> = {
  ai_shekong: '/assets/avatars/ai-shekong.webp',
  ai_xuebajuan: '/assets/avatars/ai-xuebajuan.webp',
  ai_laoshiren: '/assets/avatars/ai-laoshiren.webp',
  ai_dushe: '/assets/avatars/ai-dushe.webp',
  ai_wenyi: '/assets/avatars/ai-wenyi.webp',
  ai_huobao: '/assets/avatars/ai-huobao.webp',
};

const HUMAN_AVATARS: Record<string, string> = {
  human_1: '/assets/avatars/human-candidate-1.webp',
  human_2: '/assets/avatars/human-candidate-2.webp',
  human_3: '/assets/avatars/human-candidate-3.webp',
  human_4: '/assets/avatars/human-candidate-4.webp',
};

interface SeatLabProps {
  seats: readonly Seat[];
  selectedSeatId?: string;
  humanAvatarId?: string;
}

export function SeatLab({ seats, selectedSeatId, humanAvatarId = 'human_1' }: SeatLabProps) {
  return (
    <section className="seat-lab panel" aria-labelledby="seats-title">
      <h3 id="seats-title">六席实验室</h3>
      <ol className="seat-list">
        {seats.map((seat, index) => (
          <li
            key={seat.id}
            aria-label={`座位 ${index + 1}：${seat.name}`}
            aria-current={selectedSeatId === seat.id ? 'true' : undefined}
          >
            <img
              src={seat.isHuman
                ? HUMAN_AVATARS[humanAvatarId] ?? HUMAN_AVATARS.human_1
                : AI_AVATARS[seat.persona?.id ?? '']}
              alt={`${seat.name}头像`}
              width="64"
              height="64"
            />
            <span>座位 {index + 1}</span>{' '}
            <strong>{seat.name}</strong>{' '}
            <span>{seat.isHuman ? '（你）' : seat.isReady ? '已就绪' : '未就绪'}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
