import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { exportSession, type PlayerDataStore, type StoreResult } from '../data/playerDataStore';
import type { GameSnapshotV1 } from '../game/gameMachine';

interface DataManagerProps {
  snapshot: GameSnapshotV1;
  dataStore: PlayerDataStore;
  consent: boolean;
  persistenceResult?: StoreResult;
}

export function DataManager({ snapshot, dataStore, consent, persistenceResult }: DataManagerProps) {
  const [inspecting, setInspecting] = useState(false);
  const [confirmingExport, setConfirmingExport] = useState(false);
  const [status, setStatus] = useState('');
  const [deleted, setDeleted] = useState(false);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const confirmExportRef = useRef<HTMLButtonElement>(null);
  const cancelExportRef = useRef<HTMLButtonElement>(null);
  const exported = exportSession(snapshot);

  useEffect(() => {
    if (confirmingExport) confirmExportRef.current?.focus();
  }, [confirmingExport]);

  function closeExportDialog() {
    setConfirmingExport(false);
    exportTriggerRef.current?.focus();
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeExportDialog();
      return;
    }
    if (event.key !== 'Tab') return;

    if (event.shiftKey && document.activeElement === confirmExportRef.current) {
      event.preventDefault();
      cancelExportRef.current?.focus();
    } else if (!event.shiftKey && document.activeElement === cancelExportRef.current) {
      event.preventDefault();
      confirmExportRef.current?.focus();
    }
  }

  function deleteData() {
    const result = dataStore.deleteSession();
    if (result.ok && result.mode === 'persistent') {
      setDeleted(true);
      setStatus('本局数据已删除（设备持久数据）。');
    } else if (result.error) {
      setStatus('无法从设备删除持久数据；当前页面内存已清除。');
    } else {
      setDeleted(true);
      setStatus('当前页面内存数据已清除。');
    }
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
      closeExportDialog();
    }
  }

  return (
    <section aria-labelledby="data-manager-title">
      <h3 id="data-manager-title">数据管理</h3>
      {deleted ? null : <p>{consent && persistenceResult?.ok && persistenceResult.mode === 'persistent'
        ? '本局数据已保存在此设备。'
        : consent
          ? '未能保存在此设备；本局数据仅保留在当前页面内存中。'
          : '本局数据仅保留在当前页面内存中，关闭页面后不会恢复。'}</p>}
      <button type="button" onClick={() => setInspecting((value) => !value)}>
        {inspecting ? '收起本局数据' : '查看本局数据'}
      </button>
      <button type="button" onClick={deleteData}>删除本局数据</button>
      <button ref={exportTriggerRef} type="button" onClick={() => setConfirmingExport(true)}>导出本局数据</button>
      {inspecting ? (
        <pre role="region" aria-label="本局数据详情">{exported}</pre>
      ) : null}
      {confirmingExport ? (
        <div
          className="modal-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-confirm-title"
          aria-describedby="export-confirm-description"
          onKeyDown={handleDialogKeyDown}
        >
          <h4 id="export-confirm-title">确认导出本局数据</h4>
          <p id="export-confirm-description">导出文件会下载到你的设备，可能包含经过脱敏的本局回答。确定继续吗？</p>
          <button ref={confirmExportRef} type="button" onClick={confirmExport}>确认导出</button>
          <button ref={cancelExportRef} type="button" onClick={closeExportDialog}>取消</button>
        </div>
      ) : null}
      {status ? <p role="status">{status}</p> : null}
    </section>
  );
}
