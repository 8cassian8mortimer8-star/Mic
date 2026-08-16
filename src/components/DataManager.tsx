import { useState } from 'react';
import { exportSession, type PlayerDataStore } from '../data/playerDataStore';
import type { GameSnapshotV1 } from '../game/gameMachine';

interface DataManagerProps {
  snapshot: GameSnapshotV1;
  dataStore: PlayerDataStore;
  consent: boolean;
}

export function DataManager({ snapshot, dataStore, consent }: DataManagerProps) {
  const [inspecting, setInspecting] = useState(false);
  const [confirmingExport, setConfirmingExport] = useState(false);
  const [status, setStatus] = useState('');
  const exported = exportSession(snapshot);

  function deleteData() {
    dataStore.deleteSession();
    setStatus('本局数据已删除。');
  }

  function confirmExport() {
    try {
      const blob = new Blob([exported], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `whos-real-session-${snapshot.state.randomSeed}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setStatus('本局数据已导出。');
    } catch {
      setStatus('导出失败，请稍后重试。');
    } finally {
      setConfirmingExport(false);
    }
  }

  return (
    <section aria-labelledby="data-manager-title">
      <h3 id="data-manager-title">数据管理</h3>
      <p>{consent
        ? '本局数据已保存在此设备。'
        : '本局数据仅保留在当前页面内存中，关闭页面后不会恢复。'}</p>
      <button type="button" onClick={() => setInspecting((value) => !value)}>
        {inspecting ? '收起本局数据' : '查看本局数据'}
      </button>
      <button type="button" onClick={deleteData}>删除本局数据</button>
      <button type="button" onClick={() => setConfirmingExport(true)}>导出本局数据</button>
      {inspecting ? (
        <pre role="region" aria-label="本局数据详情">{exported}</pre>
      ) : null}
      {confirmingExport ? (
        <div role="dialog" aria-modal="true" aria-labelledby="export-confirm-title">
          <h4 id="export-confirm-title">确认导出本局数据</h4>
          <p>导出文件会下载到你的设备，可能包含经过脱敏的本局回答。确定继续吗？</p>
          <button type="button" onClick={confirmExport}>确认导出</button>
          <button type="button" onClick={() => setConfirmingExport(false)}>取消</button>
        </div>
      ) : null}
      {status ? <p role="status">{status}</p> : null}
    </section>
  );
}
