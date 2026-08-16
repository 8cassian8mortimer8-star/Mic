import type { Seat } from '../game/types';

interface SeatLabProps {
  seats: readonly Seat[];
  selectedSeatId?: string;
}

export function SeatLab({ seats, selectedSeatId }: SeatLabProps) {
  return (
    <section aria-labelledby="seats-title">
      <h3 id="seats-title">六席实验室</h3>
      <ol>
        {seats.map((seat, index) => (
          <li
            key={seat.id}
            aria-label={`座位 ${index + 1}：${seat.name}`}
            aria-current={selectedSeatId === seat.id ? 'true' : undefined}
          >
            <span>座位 {index + 1}</span>{' '}
            <strong>{seat.name}</strong>{' '}
            <span>{seat.isHuman ? '（你）' : seat.isReady ? '已就绪' : '未就绪'}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
