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
  const [withdrawn, setWithdrawn] = useState(false);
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
    const result = dataStore.deleteSession(persistenceResult?.sessionId);
    if (result.ok && result.mode === 'persistent') {
      setDeleted(true);
      setStatus('已删除设备上的保存副本，当前结算仍在内存。');
    } else if (result.error) {
      setStatus('无法删除设备上的保存副本；当前结算仍在内存。');
    } else {
      setDeleted(true);
      setStatus('当前没有设备保存副本；当前结算仍在内存。');
    }
  }

  function withdrawConsent() {
    const sessionId = persistenceResult?.sessionId;
    if (!sessionId) {
      setStatus('当前没有可撤回的设备保存授权；当前结算仍在内存。');
      return;
    }
    const result = dataStore.withdrawConsent(sessionId);
    if (result.ok && result.mode === 'persistent') {
      setWithdrawn(true);
      setStatus('已撤回本局保存授权；现有设备副本仍保留，可单独删除或清空。');
    } else {
      setStatus('撤回授权未能写入设备；当前结算仍在内存。');
    }
  }

  function clearAllData() {
    const result = dataStore.clearAll();
    if (result.ok && result.mode === 'persistent') {
      setDeleted(true);
      setStatus('已清空设备上的全部保存对局，当前结算仍在内存。');
    } else if (result.error) {
      setStatus('无法清空设备上的保存对局；当前结算仍在内存。');
    } else {
      setDeleted(true);
      setStatus('当前没有设备保存对局；当前结算仍在内存。');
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
      {deleted ? null : <p>{consent && !withdrawn && persistenceResult?.ok && persistenceResult.mode === 'persistent'
        ? '本局数据已保存在此设备。'
        : consent
          ? '未能保存在此设备；本局数据仅保留在当前页面内存中。'
          : '本局数据仅保留在当前页面内存中，关闭页面后不会恢复。'}</p>}
      <button type="button" onClick={() => setInspecting((value) => !value)}>
        {inspecting ? '收起本局数据' : '查看本局数据'}
      </button>
      {consent && !withdrawn ? <button type="button" onClick={withdrawConsent}>撤回保存授权</button> : null}
      <button type="button" onClick={deleteData}>删除本局数据</button>
      <button type="button" onClick={clearAllData}>清空全部保存对局</button>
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
          <p id="export-confirm-description">
            此文件由你主动下载，可用于后续 AI 训练。基础脱敏无法识别所有个人信息，请人工检查全部内容后再分享或使用。确定继续吗？
          </p>
          <button ref={confirmExportRef} type="button" onClick={confirmExport}>确认导出</button>
          <button ref={cancelExportRef} type="button" onClick={closeExportDialog}>取消</button>
        </div>
      ) : null}
      {status ? <p role="status">{status}</p> : null}
    </section>
  );
}
