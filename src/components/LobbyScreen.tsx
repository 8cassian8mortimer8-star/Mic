import { useState, type FormEvent } from 'react';

const AVATARS = [
  { id: 'human_1', label: '圆点' },
  { id: 'human_2', label: '方块' },
  { id: 'human_3', label: '星形' },
] as const;

type AvatarId = (typeof AVATARS)[number]['id'];

export interface PlayerSetup {
  nickname: string;
  avatarId: AvatarId;
}

interface LobbyScreenProps {
  onJoin(setup: PlayerSetup): void;
}

export function LobbyScreen({ onJoin }: LobbyScreenProps) {
  const [nickname, setNickname] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>(AVATARS[0].id);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (nickname.trim()) onJoin({ nickname: nickname.trim(), avatarId });
  }

  return (
    <section aria-labelledby="lobby-title">
      <h2 id="lobby-title">游戏大厅</h2>
      <p>六个座位中只有一位真人。用自然回答藏好自己，也找出最像真人的 AI。</p>
      <form onSubmit={handleSubmit}>
        <label htmlFor="nickname">玩家昵称</label>
        <input
          id="nickname"
          name="nickname"
          value={nickname}
          maxLength={24}
          autoComplete="nickname"
          onChange={(event) => setNickname(event.currentTarget.value)}
        />
        <fieldset>
          <legend>选择头像</legend>
          {AVATARS.map((avatar) => (
            <label key={avatar.id}>
              <input
                type="radio"
                name="avatar"
                value={avatar.id}
                checked={avatarId === avatar.id}
                onChange={() => setAvatarId(avatar.id)}
              />
              {avatar.label}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={!nickname.trim()}>加入对局</button>
      </form>
    </section>
  );
}
